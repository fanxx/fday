#!/usr/bin/env python3
"""Minimal CONNECT proxy that pins github.com to a verified IP.

Purpose: work around flaky/polluted DNS for github.com by always connecting
to a known-good IP, while preserving correct TLS SNI (the client still sends
SNI=github.com), so certificate verification keeps working.

Run:  python gh-pin-proxy.py [port]
"""
import socket
import sys
import threading

GITHUB_COM_IPS = ["20.247.166.64", "20.205.243.166", "192.30.255.112", "192.30.255.113"]
GITHUB_IO_IPS = ["185.199.108.153"]


def resolve_candidates(host):
    if host == "github.com" or host == "www.github.com":
        return GITHUB_COM_IPS
    if host == "github.io" or host.endswith(".github.io"):
        return GITHUB_IO_IPS
    return [host]


def connect_upstream(host, port):
    candidates = resolve_candidates(host)
    last_err = None
    for cand in candidates:
        try:
            return socket.create_connection((cand, port), timeout=8)
        except OSError as e:
            last_err = e
    raise last_err if last_err else OSError("no upstream")


def pipe(a, b):
    try:
        while True:
            data = a.recv(65536)
            if not data:
                break
            b.sendall(data)
    except OSError:
        pass
    finally:
        try:
            b.shutdown(socket.SHUT_WR)
        except OSError:
            pass


def handle(client):
    upstream = None
    try:
        data = client.recv(8192)
        if not data:
            return
        line = data.split(b"\r\n", 1)[0]
        parts = line.split(b" ")
        if len(parts) < 2 or parts[0] != b"CONNECT":
            client.sendall(b"HTTP/1.1 400 Bad Request\r\n\r\n")
            return
        target = parts[1]
        host_b, _, port_b = target.partition(b":")
        host = host_b.decode("ascii", "ignore")
        port = int(port_b) if port_b else 443
        upstream = connect_upstream(host, port)
        client.sendall(b"HTTP/1.1 200 Connection Established\r\n\r\n")
        t1 = threading.Thread(target=pipe, args=(client, upstream))
        t2 = threading.Thread(target=pipe, args=(upstream, client))
        t1.daemon = True
        t2.daemon = True
        t1.start()
        t2.start()
        t1.join()
        t2.join()
    except OSError:
        pass
    finally:
        try:
            client.close()
        except OSError:
            pass
        if upstream is not None:
            try:
                upstream.close()
            except OSError:
                pass


def main():
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 8787
    srv = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
    srv.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
    srv.bind(("127.0.0.1", port))
    srv.listen(100)
    print(f"pin-proxy listening on 127.0.0.1:{port}", flush=True)
    while True:
        c, _ = srv.accept()
        threading.Thread(target=handle, args=(c,), daemon=True).start()


if __name__ == "__main__":
    main()
