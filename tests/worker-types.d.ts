// The few Cloudflare types the map host (maps-host/) uses, so that its test can be type-checked here.
interface R2Object { arrayBuffer(): Promise<ArrayBuffer>; body: ReadableStream }
interface R2Bucket { get(key: string, options?: { range?: { offset: number; length: number } }): Promise<R2Object | null> }
interface KVNamespace { get(key: string, options: { type: "arrayBuffer"; cacheTtl?: number }): Promise<ArrayBuffer | null> }
