# -*- coding: utf-8 -*-
"""
生成 App 图标（PNG），纯标准库实现，无需安装任何依赖。
设计：低饱和墨绿底 + 白色「雷达」图案（同心圆环 + 中心点 + 扫描线 + 目标点），
呼应应用名「FDAY」。
输出到 assets/icons/ 下：
  icon-192.png / icon-512.png / maskable-512.png / apple-touch-icon.png
"""
import zlib, struct, os

ACCENT = (74, 106, 97, 255)   # #4A6A61 页面强调色
WHITE  = (255, 255, 255, 255)


def write_png(path, w, h, get_pixel):
    """用 get_pixel(x, y) -> (r,g,b,a) 逐像素生成一张 PNG。"""
    raw = bytearray()
    for y in range(h):
        raw.append(0)  # 每行开头一个 filter 字节，0 表示不过滤
        for x in range(w):
            raw += bytes(get_pixel(x, y))

    def chunk(typ, data):
        c = struct.pack('>I', len(data)) + typ + data
        c += struct.pack('>I', zlib.crc32(typ + data) & 0xffffffff)
        return c

    ihdr = struct.pack('>IIBBBBB', w, h, 8, 6, 0, 0, 0)  # 8 位深、RGBA
    png = (b'\x89PNG\r\n\x1a\n'
           + chunk(b'IHDR', ihdr)
           + chunk(b'IDAT', zlib.compress(bytes(raw), 9))
           + chunk(b'IEND', b''))
    with open(path, 'wb') as f:
        f.write(png)
    print('生成', os.path.relpath(path))


def in_rounded(nx, ny, r):
    """判断归一化坐标是否落在圆角正方形内（nx,ny ∈ [-1,1]，圆角半径 r）。"""
    ax, ay = abs(nx), abs(ny)
    if ax <= 1 - r or ay <= 1 - r:
        return True
    dx, dy = ax - (1 - r), ay - (1 - r)
    return dx * dx + dy * dy <= r * r


def on_radar(nx, ny, cs):
    """判断归一化坐标是否落在「雷达」图形上。cs 是图形整体缩放（maskable 用）。"""
    d = (nx * nx + ny * ny) ** 0.5
    w = 0.042                              # 线条半宽
    for R in (0.16, 0.26, 0.36):           # 三圈同心圆环
        if abs(d - R * cs) <= w * cs:
            return True
    if d <= 0.065 * cs:                     # 中心点
        return True
    if 0 <= nx <= 0.40 * cs and abs(ny) <= w * cs:  # 扫描线（向右）
        return True
    ex, ey = 0.40 * cs, 0.0                 # 扫描线末端的目标点
    if (nx - ex) ** 2 + (ny - ey) ** 2 <= (0.05 * cs) ** 2:
        return True
    return False


def render(size, rounded, cs, path):
    K = 3  # 3x3 超采样，做抗锯齿

    def get_pixel(x, y):
        r = g = b = a = 0
        for sy in range(K):
            for sx in range(K):
                nx = ((x + (sx + 0.5) / K) / size) * 2 - 1
                ny = ((y + (sy + 0.5) / K) / size) * 2 - 1
                if rounded and not in_rounded(nx, ny, 0.22):
                    c = (0, 0, 0, 0)          # 圆角外透明
                elif on_radar(nx, ny, cs):
                    c = WHITE
                else:
                    c = ACCENT
                r += c[0]; g += c[1]; b += c[2]; a += c[3]
        n = K * K
        return (r // n, g // n, b // n, a // n)

    write_png(path, size, size, get_pixel)


def main():
    out = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'assets', 'icons')
    os.makedirs(out, exist_ok=True)
    render(192, True, 1.0,  os.path.join(out, 'icon-192.png'))
    render(512, True, 1.0,  os.path.join(out, 'icon-512.png'))
    render(512, False, 0.78, os.path.join(out, 'maskable-512.png'))  # 内容收进安全区
    render(180, False, 1.0,  os.path.join(out, 'apple-touch-icon.png'))


if __name__ == '__main__':
    main()
