// Retry incomplete public JSON downloads in bounded ranges, always within one ETag.
export async function questSource(url) {
    const request = async headers => {
        const res = await fetch(url, { headers, signal: AbortSignal.timeout(15000) });
        if (!res.ok) throw Error(url + ": " + res.status);
        return res;
    };
    try {
        return await (await request({})).json();
    } catch (error) {
        console.warn(url, error.message, "retrying with ranges");
    }
    const width = 16384;
    const chunks = [];
    let size, tag, next = 0;
    async function part(start) {
        const end = Math.min(start + width, size ?? Infinity) - 1;
        for (let attempt = 0; ; attempt++) {
            try {
                const res = await request({ Range: "bytes=" + start + "-" + end, "Accept-Encoding": "identity" });
                const range = res.headers.get("content-range");
                const etag = res.headers.get("etag");
                if (res.status !== 206 || !etag || !range) throw Error("Range unavailable " + url);
                size ??= Number(range.split("/")[1]);
                tag ??= etag;
                if (!Number.isSafeInteger(size) || size > 16000000 || tag !== etag ||
                    range !== "bytes " + start + "-" + Math.min(end, size - 1) + "/" + size)
                    throw Error("Inconsistent response " + url);
                const buf = Buffer.from(await res.arrayBuffer());
                if (buf.length !== Math.min(width, size - start)) throw Error("Incomplete response " + url);
                chunks[start / width] = buf;
                return;
            } catch (e) {
                if (attempt >= 2) throw e;
            }
        }
    }
    await part(0);
    next = width;
    await Promise.all(Array.from({ length: 4 }, async () => {
        while (next < size) {
            const start = next;
            next += width;
            await part(start);
        }
    }));
    return JSON.parse(Buffer.concat(chunks).toString("utf8"));
}
