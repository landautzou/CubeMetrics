import { sourceMatrix, type View } from "./crop";

const SHADER = `
struct View { a: f32, b: f32, c: f32, d: f32, e: f32, f: f32, offset: u32, out: u32 }

@group(0) @binding(0) var frame: texture_2d<f32>;
@group(0) @binding(1) var<uniform> view: View;
@group(0) @binding(2) var<storage, read_write> tensor: array<f32>;

fn tap(x: i32, y: i32, size: vec2i) -> vec3f {
  if (x < 0 || y < 0 || x >= size.x || y >= size.y) { return vec3f(128.0 / 255.0); }
  return textureLoad(frame, vec2i(x, y), 0).rgb;
}

@compute @workgroup_size(16, 16)
fn main(@builtin(global_invocation_id) id: vec3u) {
  if (id.x >= view.out || id.y >= view.out) { return; }
  let x = f32(id.x);
  let y = f32(id.y);
  let sx = round((view.a * x + view.b * y + view.c) * 32.0);
  let sy = round((view.d * x + view.e * y + view.f) * 32.0);
  let ix = i32(floor(sx / 32.0));
  let iy = i32(floor(sy / 32.0));
  let fx = (sx - f32(ix) * 32.0) / 32.0;
  let fy = (sy - f32(iy) * 32.0) / 32.0;
  let size = vec2i(textureDimensions(frame));
  let top = mix(tap(ix, iy, size), tap(ix + 1, iy, size), fx);
  let bottom = mix(tap(ix, iy + 1, size), tap(ix + 1, iy + 1, size), fx);
  let rgb = round(mix(top, bottom, fy) * 255.0) / 255.0;
  let plane = view.out * view.out;
  let at = view.offset + id.y * view.out + id.x;
  tensor[at] = rgb.r;
  tensor[at + plane] = rgb.g;
  tensor[at + 2u * plane] = rgb.b;
}
`;

const BUFFER = { COPY_SRC: 4, COPY_DST: 8, UNIFORM: 64, STORAGE: 128 } as const;
const TEXTURE = { COPY_DST: 2, TEXTURE_BINDING: 4, RENDER_ATTACHMENT: 16 } as const;
const BLOCK = 256;
const GROUP = 16;
const KEPT_TENSORS = 4;

export interface Crop {
  texture: GPUTexture;
  view: View;
}

export interface Cropper {
  store: (frame: VideoFrame) => Promise<GPUTexture>;
  release: (texture: GPUTexture) => void;
  crop: (crops: readonly Crop[], out: number) => GPUBuffer;
}

export function createCropper(device: GPUDevice): Cropper {
  const pipeline = device.createComputePipeline({
    layout: "auto",
    compute: { module: device.createShaderModule({ code: SHADER }), entryPoint: "main" },
  });
  const spare: GPUTexture[] = [];
  const spareBytes: Uint8Array<ArrayBuffer>[] = [];
  const tensors = new Map<string, GPUBuffer>();
  let params = device.createBuffer({ size: BLOCK, usage: BUFFER.UNIFORM | BUFFER.COPY_DST });

  const tensorBuffer = (count: number, out: number) => {
    const key = `${count}x${out}`;
    const kept = tensors.get(key);
    tensors.delete(key);
    for (const [other, buffer] of tensors) {
      if (tensors.size < KEPT_TENSORS) break;
      buffer.destroy();
      tensors.delete(other);
    }
    const tensor =
      kept ??
      device.createBuffer({
        size: count * 3 * out * out * 4,
        usage: BUFFER.STORAGE | BUFFER.COPY_SRC | BUFFER.COPY_DST,
      });
    tensors.set(key, tensor);
    return tensor;
  };

  return {
    async store(frame) {
      const width = frame.displayWidth;
      const height = frame.displayHeight;
      const reuse = spare.findIndex((t) => t.width === width && t.height === height);
      const texture =
        reuse === -1
          ? device.createTexture({
              size: [width, height],
              format: "rgba8unorm",
              usage: TEXTURE.TEXTURE_BINDING | TEXTURE.COPY_DST | TEXTURE.RENDER_ATTACHMENT,
            })
          : spare.splice(reuse, 1)[0]!;
      const row = 4 * width;
      const held = spareBytes.pop();
      const bytes = held?.length === row * height ? held : new Uint8Array(row * height);
      try {
        await frame.copyTo(bytes, { format: "RGBA", layout: [{ offset: 0, stride: row }] });
        device.queue.writeTexture({ texture }, bytes, { bytesPerRow: row }, [width, height]);
      } catch {
        device.queue.copyExternalImageToTexture({ source: frame }, { texture }, [width, height]);
      }
      spareBytes.push(bytes);
      return texture;
    },
    release(texture) {
      spare.push(texture);
    },
    crop(crops, out) {
      if (params.size < crops.length * BLOCK) {
        params.destroy();
        params = device.createBuffer({
          size: crops.length * BLOCK,
          usage: BUFFER.UNIFORM | BUFFER.COPY_DST,
        });
      }
      const tensor = tensorBuffer(crops.length, out);
      const values = new ArrayBuffer(crops.length * BLOCK);
      crops.forEach(({ view }, i) => {
        new Float32Array(values, i * BLOCK, 6).set(sourceMatrix(view));
        new Uint32Array(values, i * BLOCK + 24, 2).set([i * 3 * out * out, out]);
      });
      device.queue.writeBuffer(params, 0, values);
      const encoder = device.createCommandEncoder();
      const pass = encoder.beginComputePass();
      pass.setPipeline(pipeline);
      crops.forEach(({ texture }, i) => {
        pass.setBindGroup(
          0,
          device.createBindGroup({
            layout: pipeline.getBindGroupLayout(0),
            entries: [
              { binding: 0, resource: texture.createView() },
              { binding: 1, resource: { buffer: params, offset: i * BLOCK, size: 32 } },
              { binding: 2, resource: { buffer: tensor } },
            ],
          }),
        );
        const groups = Math.ceil(out / GROUP);
        pass.dispatchWorkgroups(groups, groups);
      });
      pass.end();
      device.queue.submit([encoder.finish()]);
      return tensor;
    },
  };
}
