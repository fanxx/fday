# -*- coding: utf-8 -*-
"""
把一张 PNG 缩放到指定尺寸（双线性插值），纯标准库实现，无第三方依赖。
用途：Edge headless 在极小视口（<400px）下渲染 SVG 会坐标错乱，
      所以先用 512 大图渲染（正常），再用本脚本缩放出 192 / 180 小图。

用法：python resize-png.py <输入.png> <目标宽度> <输出.png>
"""
import zlib, struct, sys


def decode_png(path):
    data = open(path, 'rb').read()
    assert data[:8] == b'\x89PNG\r\n\x1a\n', 'not a png'
    pos, idat = 8, b''
    w = h = None
    while pos < len(data):
        length = struct.unpack('>I', data[pos:pos + 4])[0]
        ctype = data[pos + 4:pos + 8]
        chunk = data[pos + 8:pos + 8 + length]
        if ctype == b'IHDR':
            w, h, _, colortype = struct.unpack('>IIBB', chunk[:10])
        elif ctype == b'IDAT':
            idat += chunk
        pos += 12 + length
    assert colortype in (2, 6), 'need RGB/RGBA png'
    raw = zlib.decompress(idat)
    bpp = 4 if colortype == 6 else 3
    stride = w * bpp
    out, prev = bytearray(), bytearray(stride)
    i = 0
    for _ in range(h):
        f = raw[i]; i += 1
        line = bytearray(raw[i:i + stride]); i += stride
        if f == 1:      # Sub
            for x in range(bpp, stride):
                line[x] = (line[x] + line[x - bpp]) & 255
        elif f == 2:    # Up
            for x in range(stride):
                line[x] = (line[x] + prev[x]) & 255
        elif f == 3:    # Average
            for x in range(stride):
                a = line[x - bpp] if x >= bpp else 0
                line[x] = (line[x] + ((a + prev[x]) >> 1)) & 255
        elif f == 4:    # Paeth
            for x in range(stride):
                a = line[x - bpp] if x >= bpp else 0
                b = prev[x]
                c = prev[x - bpp] if x >= bpp else 0
                p = a + b - c
                pa, pb, pc = abs(p - a), abs(p - b), abs(p - c)
                pr = a if (pa <= pb and pa <= pc) else (b if pb <= pc else c)
                line[x] = (line[x] + pr) & 255
        out += line
        prev = line
    if bpp == 3:
        rgba = bytearray(w * h * 4)
        j = 0
        for k in range(0, len(out), 3):
            rgba[j:j + 3] = out[k:k + 3]
            rgba[j + 3] = 255
            j += 4
        return w, h, bytes(rgba)
    return w, h, bytes(out)


def encode_png(path, w, h, rgba):
    def chunk(typ, d):
        c = struct.pack('>I', len(d)) + typ + d
        return c + struct.pack('>I', zlib.crc32(typ + d) & 0xffffffff)
    ihdr = struct.pack('>IIBBBBB', w, h, 8, 6, 0, 0, 0)
    stride = w * 4
    raw = bytearray()
    for y in range(h):
        raw.append(0)
        raw += rgba[y * stride:(y + 1) * stride]
    png = (b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', ihdr)
           + chunk(b'IDAT', zlib.compress(bytes(raw), 9)) + chunk(b'IEND', b''))
    open(path, 'wb').write(png)


def resize(src_w, src_h, src, dst_w, dst_h):
    dst = bytearray(dst_w * dst_h * 4)
    for dy in range(dst_h):
        sy = (dy + 0.5) * src_h / dst_h - 0.5
        sy0 = max(int(sy), 0); sy1 = min(sy0 + 1, src_h - 1); fy = sy - sy0
        for dx in range(dst_w):
            sx = (dx + 0.5) * src_w / dst_w - 0.5
            sx0 = max(int(sx), 0); sx1 = min(sx0 + 1, src_w - 1); fx = sx - sx0
            di = (dy * dst_w + dx) * 4
            for c in range(4):
                top = src[(sy0 * src_w + sx0) * 4 + c] * (1 - fx) + src[(sy0 * src_w + sx1) * 4 + c] * fx
                bot = src[(sy1 * src_w + sx0) * 4 + c] * (1 - fx) + src[(sy1 * src_w + sx1) * 4 + c] * fx
                dst[di + c] = int(top * (1 - fy) + bot * fy)
    return bytes(dst)


if __name__ == '__main__':
    src, dw, dst = sys.argv[1], int(sys.argv[2]), sys.argv[3]
    w, h, px = decode_png(src)
    encode_png(dst, dw, dw, resize(w, h, px, dw, dw))
    print('resize %s %dx%d -> %s (%dx%d)' % (src, w, h, dst, dw, dw))
