/*
 * Manda un pedido de prueba al webhook local, con la misma forma que un push de Pub/Sub.
 * Requiere la API corriendo con NODE_ENV=development y SKIP_JWT_VERIFY=true.
 *
 *   pnpm --filter @gestor/api send-test-order            un pedido nuevo
 *   pnpm --filter @gestor/api send-test-order 1043 3     el pedido 1043, entregado 3 veces
 */
import { armarPush, pedidoDeEjemplo } from "../test/ejemplos.ts";

const url = process.env.WEBHOOK_URL ?? `http://127.0.0.1:${process.env.PORT ?? 3000}/webhooks/pedix`;
if (!/^https?:\/\/(127\.0\.0\.1|localhost)[:/]/.test(url)) {
  throw new Error(`Este script es solo para probar en local (URL: ${url})`);
}

const id = Number(process.argv[2] ?? Math.floor(Date.now() / 1000));
const veces = Number(process.argv[3] ?? 1);
const cuerpo = JSON.stringify(armarPush({ messageId: `msg-prueba-${id}`, afterData: { ...pedidoDeEjemplo, id, created: new Date().toISOString() } }));

for (let i = 1; i <= veces; i++) {
  const inicio = performance.now();
  const r = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: cuerpo });
  console.log(`pedido ${id} · entrega ${i}/${veces} → ${r.status} en ${Math.round(performance.now() - inicio)} ms`);
}
