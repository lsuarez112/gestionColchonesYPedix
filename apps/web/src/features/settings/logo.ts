// El logo se reduce a 128 px antes de guardarlo, para que pese poco (igual que el mockup).
export function readLogo(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const img = new Image()
    const url = URL.createObjectURL(file)
    img.onload = () => {
      const size = 128
      const canvas = document.createElement("canvas")
      canvas.width = canvas.height = size
      const scale = Math.min(size / img.width, size / img.height)
      canvas.getContext("2d")?.drawImage(img, (size - img.width * scale) / 2, (size - img.height * scale) / 2, img.width * scale, img.height * scale)
      URL.revokeObjectURL(url)
      resolve(canvas.toDataURL("image/png"))
    }
    img.onerror = () => {
      URL.revokeObjectURL(url)
      reject(new Error("image"))
    }
    img.src = url
  })
}
