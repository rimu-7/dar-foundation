import assert from "node:assert/strict"
import { test } from "node:test"
import sharp from "sharp"
import { UTApi } from "uploadthing/server"
import { imageDecoder } from "../src/lib/uploadthing.js"
test("image processing accepts supported raster images and rejects SVG before decoding", async () => {
  const raster = await sharp({
    create: { width: 10, height: 10, channels: 3, background: "#ffffff" },
  })
    .png()
    .toBuffer()
  assert.equal((await (await imageDecoder(raster)).metadata()).format, "png")
  await assert.rejects(
    imageDecoder(
      Buffer.from(
        '<svg xmlns="http://www.w3.org/2000/svg" width="20000" height="20000"></svg>'
      )
    ),
    /Unsupported image encoding/
  )
  const huge = await sharp({
    create: { width: 5000, height: 5000, channels: 3, background: "#ffffff" },
  })
    .png()
    .toBuffer()
  await assert.rejects(imageDecoder(huge), /pixel limit/i)
})
test("UploadThing deletion remains compatible with the patched Effect dependencies", async () => {
  let requests = 0
  const provider = new UTApi({
    token: Buffer.from(
      JSON.stringify({
        apiKey: "sk_test_00000000000000000000000000000000",
        appId: "hardening-test",
        regions: ["sea1"],
      })
    ).toString("base64"),
    fetch: async () => {
      requests++
      return new Response(JSON.stringify({ success: true, deletedCount: 1 }), {
        headers: { "Content-Type": "application/json" },
      })
    },
  })
  const result = await provider.deleteFiles("owned-test-key")
  assert.equal(result.success, true)
  assert.equal(requests, 1)
})

test("UploadThing upload remains compatible with patched Effect and platform packages", async () => {
  let requests = 0
  const provider = new UTApi({
    token: Buffer.from(
      JSON.stringify({
        apiKey: "sk_test_00000000000000000000000000000000",
        appId: "hardening-test",
        regions: ["sea1"],
      })
    ).toString("base64"),
    fetch: async (_input, init) => {
      requests++
      assert.equal(init?.method, "PUT")
      return new Response(
        JSON.stringify({
          ufsUrl: "https://assets.example.test/test.webp",
          url: "https://assets.example.test/test.webp",
          appUrl: "https://assets.example.test/test.webp",
          fileHash: "test-hash",
        }),
        { headers: { "Content-Type": "application/json" } }
      )
    },
  })
  const file = new File([new Uint8Array([1, 2, 3])], "test.webp", {
    type: "image/webp",
  })
  const result = await provider.uploadFiles(file)
  assert.equal(result.error, null)
  assert.equal(result.data?.ufsUrl, "https://assets.example.test/test.webp")
  assert.equal(requests, 1)
})
