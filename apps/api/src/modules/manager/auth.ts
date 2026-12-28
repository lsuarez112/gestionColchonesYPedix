import { createHash, randomBytes, scrypt, timingSafeEqual, type ScryptOptions } from "node:crypto";
import { and, asc, eq, getTableColumns, gt, isNull, lt, ne, or } from "drizzle-orm";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { z } from "zod";
import type { Db } from "../../db/client.ts";
import { sessions, users } from "../../db/schema.ts";
import { ApiError, name, notFound, parse, slugId } from "./http.ts";
import { assertCan, permissionsSchema, type Requirement } from "./permissions.ts";

const toursBody = z.object({ seen: z.string().regex(/^[a-z-]{1,40}$/).optional(), off: z.boolean().optional() });

const { passwordHash: _neverSent, ...userColumns } = getTableColumns(users);
type User = Omit<typeof users.$inferSelect, "passwordHash">;

declare module "fastify" {
  interface FastifyRequest {
    user: User;
    tokenHash: string;
  }
  interface FastifyContextConfig {
    /** No pide sesión. */
    public?: boolean;
    admin?: boolean;
    /** Nivel que pide la ruta; con varios, alcanza cualquiera. */
    can?: readonly Requirement[];
  }
}

// --- Contraseñas ---

const SCRYPT: ScryptOptions = { N: 2 ** 15, r: 8, p: 3, maxmem: 64 * 1024 * 1024 };
/** Para que un mail que no existe cueste lo mismo que uno que sí. */
const NO_USER_HASH = `${"0".repeat(32)}:${"0".repeat(64)}`;

/** Tope de claves en cálculo o en espera, sin importar la IP: cada una ocupa la CPU unas décimas de segundo. */
const MAX_DERIVING = 20;
let deriving = 0;

async function derive(password: string, salt: string) {
  if (deriving >= MAX_DERIVING) {
    throw new ApiError(429, "too_many_attempts", "Hay muchos ingresos a la vez. Probá de nuevo en unos segundos.");
  }
  deriving++;
  try {
    return await new Promise<Buffer>((resolve, reject) =>
      scrypt(password.normalize("NFKC"), Buffer.from(salt, "hex"), 32, SCRYPT, (e, key) => (e ? reject(e) : resolve(key))),
    );
  } finally {
    deriving--;
  }
}

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16).toString("hex");
  return `${salt}:${(await derive(password, salt)).toString("hex")}`;
}

async function verifyPassword(password: string, stored = NO_USER_HASH): Promise<boolean> {
  const [salt, hash] = stored.split(":") as [string, string];
  return timingSafeEqual(await derive(password, salt), Buffer.from(hash, "hex"));
}

// --- Límite de intentos ---

/**
 * Cuenta por IP, y por mail desde esa IP: así nadie deja afuera a otro usuario probando claves con su mail.
 * shortcut: en memoria y por proceso; si la API corre en más de una instancia, pasarlo a la base.
 */
function createLimiter() {
  const WINDOW_MS = 15 * 60_000;
  let attempts = new Map<string, number>();
  let resetAt = 0;
  return {
    take(key: string, max: number) {
      if (Date.now() > resetAt) {
        attempts = new Map();
        resetAt = Date.now() + WINDOW_MS;
      }
      const count = (attempts.get(key) ?? 0) + 1;
      attempts.set(key, count);
      if (count > max) {
        throw new ApiError(429, "too_many_attempts", "Demasiados intentos. Esperá 15 minutos y probá de nuevo.");
      }
    },
    clear: (key: string) => attempts.delete(key),
  };
}

/** Una conexión IPv6 dispone de un /64 entero: cuenta como una sola. */
const clientOf = (req: FastifyRequest) => (req.ip.startsWith("::ffff:") ? req.ip : req.ip.split(":").slice(0, 4).join(":"));

// --- Sesión ---

const SESSION_SECONDS = 30 * 86_400;
const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");
const unauthorized = () => new ApiError(401, "unauthenticated", "Ingresá para continuar.");

/** Pide sesión en todas las rutas registradas en `app`, salvo las marcadas `public`. */
export function requireSession(app: FastifyInstance, db: Db) {
  app.addHook("onRequest", async (req) => {
    // SameSite=Lax deja pasar la cookie desde otros subdominios (las demos): los cambios solo salen de esta app.
    if (req.method !== "GET" && ["same-site", "cross-site"].includes(String(req.headers["sec-fetch-site"]))) {
      throw new ApiError(403, "forbidden", "Esa acción solo se puede hacer desde la app.");
    }
    if (req.routeOptions.config.public) return;
    const token = /(?:^|;\s*)session=([^;]+)/.exec(req.headers.cookie ?? "")?.[1];
    if (!token) throw unauthorized();
    const tokenHash = hashToken(token);
    const [user] = await db
      .select(userColumns)
      .from(sessions)
      .innerJoin(users, eq(users.id, sessions.userId))
      .where(and(eq(sessions.tokenHash, tokenHash), gt(sessions.expiresAt, new Date()), eq(users.status, "active")));
    if (!user) throw unauthorized();
    if (req.routeOptions.config.admin && user.role !== "admin") {
      throw new ApiError(403, "forbidden", "Solo un administrador puede hacer esto.");
    }
    const required = req.routeOptions.config.can;
    if (required) assertCan(user, ...required);
    req.user = user;
    req.tokenHash = tokenHash;

    // Con precisión de un minuto, para no escribir en cada pedido.
    const now = new Date();
    const minuteAgo = new Date(now.getTime() - 60_000);
    if (!user.lastSeenAt || user.lastSeenAt < minuteAgo) {
      await db
        .update(users)
        .set({ lastSeenAt: now })
        .where(and(eq(users.id, user.id), or(isNull(users.lastSeenAt), lt(users.lastSeenAt, minuteAgo))));
    }
  });
}

// --- Rutas ---

const email = z.string().trim().toLowerCase().max(254).pipe(z.email());
const newPassword = z.string().max(200).refine((p) => p.length >= 10, "La contraseña necesita al menos 10 caracteres.");
const typedPassword = z.string().max(200);

const registerBody = z.object({ name, email, password: newPassword });
const loginBody = z.object({ email, password: typedPassword });
const passwordBody = z.object({ current: typedPassword, next: newPassword });
const userBody = z
  .object({
    status: z.enum(["pending", "active", "disabled"]),
    role: z.enum(["admin", "operations"]),
    permissions: permissionsSchema,
    /** Null: ve los pedidos de todos los vendedores. */
    sellerId: slugId.nullable(),
    seesUnassigned: z.boolean(),
    password: newPassword,
  })
  .partial();

export function authRoutes(app: FastifyInstance, db: Db, secureCookies: boolean) {
  const limiter = createLimiter();

  const setCookie = (reply: FastifyReply, token: string, maxAge: number) =>
    reply.header(
      "set-cookie",
      `session=${token}; Path=/; Max-Age=${maxAge}; HttpOnly; SameSite=Lax${secureCookies ? "; Secure" : ""}`,
    );

  app.post("/auth/register", { config: { public: true } }, async (req, reply) => {
    // Un equipo entero puede registrarse desde el mismo wifi, y los celulares comparten IP con otros clientes de la red.
    limiter.take(`register ${clientOf(req)}`, 100);
    const { password, ...user } = parse(registerBody, req.body);
    const passwordHash = await hashPassword(password);
    await db.insert(users).values({ ...user, passwordHash }).onConflictDoNothing({ target: users.email });
    return reply.code(202).send({});
  });

  app.post("/auth/login", { config: { public: true } }, async (req, reply) => {
    const client = clientOf(req);
    limiter.take(`login ${client}`, 600);
    const body = parse(loginBody, req.body);
    const key = `login ${client} ${body.email}`;
    limiter.take(key, 10);

    const [found] = await db.select().from(users).where(eq(users.email, body.email));
    if (!(await verifyPassword(body.password, found?.passwordHash)) || !found) {
      throw new ApiError(401, "invalid_credentials", "El mail o la contraseña no son correctos.");
    }
    limiter.clear(key);
    if (found.status === "pending") {
      throw new ApiError(403, "pending_approval", "Tu cuenta espera la aprobación de un administrador.");
    }
    if (found.status === "disabled") throw new ApiError(403, "disabled", "Tu cuenta está desactivada.");

    const token = randomBytes(32).toString("base64url");
    const user = await db.transaction(async (tx) => {
      // Si la clave o el estado cambiaron mientras se verificaba, no se abre la sesión.
      const [current] = await tx
        .update(users)
        .set({ lastSeenAt: new Date() })
        .where(and(eq(users.id, found.id), eq(users.passwordHash, found.passwordHash), eq(users.status, "active")))
        .returning(userColumns);
      if (!current) throw unauthorized();
      await tx.delete(sessions).where(lt(sessions.expiresAt, new Date()));
      await tx.insert(sessions).values({
        tokenHash: hashToken(token),
        userId: current.id,
        expiresAt: new Date(Date.now() + SESSION_SECONDS * 1000),
      });
      return current;
    });
    setCookie(reply, token, SESSION_SECONDS);
    return user;
  });

  app.post("/auth/logout", async (req, reply) => {
    await db.delete(sessions).where(eq(sessions.tokenHash, req.tokenHash));
    return setCookie(reply, "", 0).code(204).send();
  });

  app.get("/auth/me", async (req) => req.user);

  app.post("/auth/password", async (req, reply) => {
    const { current, next } = parse(passwordBody, req.body);
    const key = `password ${req.user.id}`;
    limiter.take(key, 10);
    const [user] = await db.select().from(users).where(eq(users.id, req.user.id));
    if (!(await verifyPassword(current, user?.passwordHash)) || !user) {
      throw new ApiError(400, "invalid_password", "La contraseña actual no es correcta.");
    }
    limiter.clear(key);
    const passwordHash = await hashPassword(next);
    await db.transaction(async (tx) => {
      // Si un administrador la cambió mientras se verificaba, vale la del administrador.
      const updated = await tx
        .update(users)
        .set({ passwordHash })
        .where(and(eq(users.id, user.id), eq(users.passwordHash, user.passwordHash)))
        .returning({ id: users.id });
      if (updated.length === 0) throw unauthorized();
      await tx.delete(sessions).where(and(eq(sessions.userId, req.user.id), ne(sessions.tokenHash, req.tokenHash)));
    });
    return reply.code(204).send();
  });

  // Tutoriales: marca una sección como recorrida, o apaga/prende los que se abren solos. Cada uno, en su cuenta.
  app.post("/auth/tours", async (req) => {
    const { seen, off } = parse(toursBody, req.body);
    return db.transaction(async (tx) => {
      const [user] = await tx.select({ tours: users.tours }).from(users).where(eq(users.id, req.user.id)).for("update");
      if (!user) throw unauthorized();
      const tours = {
        off: off ?? user.tours.off,
        seen: seen && !user.tours.seen.includes(seen) ? [...user.tours.seen, seen].slice(-50) : user.tours.seen,
      };
      await tx.update(users).set({ tours }).where(eq(users.id, req.user.id));
      return tours;
    });
  });

  // Preferencias de cada uno al trabajar: hoy, si un artículo repetido en un pedido va en otro renglón.
  app.post("/auth/preferences", async (req) => {
    const { separateLines } = parse(z.object({ separateLines: z.boolean() }), req.body);
    await db.update(users).set({ separateLines }).where(eq(users.id, req.user.id));
    return { separateLines };
  });

  // Los nombres los usa toda la app; el mail, los permisos y el último acceso de los demás, solo el administrador.
  app.get("/users", async (req) => {
    const all = await db.select(userColumns).from(users).orderBy(asc(users.name));
    if (req.user.role === "admin") return all;
    return all.map((u) => (u.id === req.user.id ? u : { id: u.id, name: u.name, role: u.role, status: u.status }));
  });

  app.patch("/users/:id", { config: { admin: true } }, async (req) => {
    const { id } = parse(z.object({ id: z.uuid() }), req.params);
    const { password, ...changes } = parse(userBody, req.body);
    if (id === req.user.id && ((changes.role ?? "admin") !== "admin" || (changes.status ?? "active") !== "active")) {
      throw new ApiError(409, "own_account", "No podés quitarte el rol de administrador ni desactivarte.");
    }
    const passwordHash = password === undefined ? undefined : await hashPassword(password);
    return db.transaction(async (tx) => {
      // `id` a su mismo valor: un cuerpo vacío no es un error.
      const [user] = await tx
        .update(users)
        .set({ id, ...changes, passwordHash })
        .where(eq(users.id, id))
        .returning(userColumns);
      if (!user) throw notFound("ese usuario");
      if (passwordHash || user.status !== "active") await tx.delete(sessions).where(eq(sessions.userId, id));
      return user;
    });
  });
}

/** Asegura que haya un administrador. Devuelve false si no hay ninguno y faltan las credenciales. */
export async function ensureAdmin(db: Db, adminEmail?: string, password?: string): Promise<boolean> {
  const [admin] = await db
    .select({ id: users.id })
    .from(users)
    .where(and(eq(users.role, "admin"), eq(users.status, "active")))
    .limit(1);
  if (admin) return true;
  if (!adminEmail || !password) return false;

  // Al promover también se pisa la clave: el registro es abierto y ese mail pudo anotarlo otra persona.
  const access = { role: "admin", status: "active", passwordHash: await hashPassword(password) } as const;
  await db.transaction(async (tx) => {
    const [user] = await tx
      .insert(users)
      .values({ name: "Administrador", email: adminEmail, ...access })
      .onConflictDoUpdate({ target: users.email, set: access })
      .returning({ id: users.id });
    await tx.delete(sessions).where(eq(sessions.userId, user!.id));
  });
  return true;
}
