"""Orthogonal A* router on the sheet grid. Wires are sets of unit edges per net."""
import heapq
import math

DIRS = ((1, 0), (-1, 0), (0, 1), (0, -1))


class Router:
    def __init__(self, width, height, bboxes, reserved):
        """bboxes: symbol keep-outs. reserved: {cell: net} for pins and pin stubs."""
        self.w, self.h = width, height
        self.blocked, self.near = set(), set()
        for x0, y0, x1, y1 in bboxes:
            for x in range(math.ceil(x0), math.floor(x1) + 1):
                for y in range(math.ceil(y0), math.floor(y1) + 1):
                    self.blocked.add((x, y))
            for x in range(math.ceil(x0) - 1, math.floor(x1) + 2):
                for y in range(math.ceil(y0) - 1, math.floor(y1) + 2):
                    self.near.add((x, y))
        self.reserved = reserved
        self.edges = {}                       # cell -> {net: set(directions)}

    def add_edge(self, net, a, b):
        d = (b[0] - a[0], b[1] - a[1])
        self.edges.setdefault(a, {}).setdefault(net, set()).add(d)
        self.edges.setdefault(b, {}).setdefault(net, set()).add((-d[0], -d[1]))

    def _foreign(self, cell, net):
        return [d for n, d in self.edges.get(cell, {}).items() if n != net]

    def _search(self, net, start, goals):
        heap = [(0, 0, start, None)]
        best, parent, tick = {(start, None): 0}, {}, 0
        while heap:
            cost, _, cell, heading = heapq.heappop(heap)
            if cost > best[(cell, heading)]:
                continue
            if cell in goals and not self._foreign(cell, net):
                path, key = [cell], (cell, heading)
                while key in parent:
                    key = parent[key]
                    path.append(key[0])
                return path[::-1]
            crossing = bool(self._foreign(cell, net))
            for d in DIRS:
                if heading and d == (-heading[0], -heading[1]):
                    continue
                if crossing and d != heading:      # never turn on another net
                    continue
                nxt = (cell[0] + d[0], cell[1] + d[1])
                if not (1 <= nxt[0] < self.w and 1 <= nxt[1] < self.h):
                    continue
                if nxt in self.blocked and self.reserved.get(nxt) != net:
                    continue
                if self.reserved.get(nxt, net) != net:
                    continue
                step = 1.0
                if heading and d != heading:
                    step += 4
                other = self._foreign(nxt, net)
                if other:
                    # only a clean perpendicular crossing of a straight wire
                    perp = {(d[1], d[0]), (-d[1], -d[0])}
                    if len(other) > 1 or other[0] != perp:
                        continue
                    step += 8
                if nxt in self.near:
                    step += 1.5
                if any(self._foreign((nxt[0] + s * d[1], nxt[1] + s * d[0]), net) for s in (1, -1)):
                    step += 1.0
                key = (nxt, d)
                if cost + step < best.get(key, math.inf):
                    best[key] = cost + step
                    parent[key] = (cell, heading)
                    tick += 1
                    heapq.heappush(heap, (cost + step, tick, nxt, d))
        return None

    def follow(self, net, path):
        """Route through the listed cells in order (author-chosen trunk)."""
        for a, b in zip(path, path[1:]):
            cells = self._search(net, a, {b})
            if cells is None:
                raise ValueError(f"no route for net {net} from grid {a} to {b}")
            for p, q in zip(cells, cells[1:]):
                self.add_edge(net, p, q)

    def route(self, net, terminals, done=()):
        """Connect every terminal cell of one net into one tree."""
        tree = set(done) or {terminals[0]}
        todo = [t for t in terminals if t not in tree]
        while todo:
            t = min(todo, key=lambda c: min(abs(c[0] - a) + abs(c[1] - b) for a, b in tree))
            todo.remove(t)
            path = self._search(net, t, tree)
            if path is None:
                raise ValueError(f"no route for net {net} from grid cell {t}; give the parts more room")
            for a, b in zip(path, path[1:]):
                self.add_edge(net, a, b)
            tree.update(path)

    def segments(self):
        """Merge unit edges into straight segments, split at junctions."""
        out, junctions = [], []
        nets = sorted({n for m in self.edges.values() for n in m})
        for net in nets:
            adj = {c: m[net] for c, m in self.edges.items() if net in m}
            node = {c for c, d in adj.items()
                    if len(d) != 2 or not all((-x, -y) in d for x, y in d)}
            junctions += [c for c, d in adj.items() if len(d) >= 3]
            seen = set()
            for c in sorted(node):
                for d in sorted(adj[c]):
                    if (c, d) in seen:
                        continue
                    cur = c
                    while True:
                        seen.add((cur, d))
                        cur = (cur[0] + d[0], cur[1] + d[1])
                        seen.add((cur, (-d[0], -d[1])))
                        if cur in node:
                            break
                    out.append((net, c, cur))
        return out, junctions
