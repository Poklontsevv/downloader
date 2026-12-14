"""Per-segment masks. Coordinates identify the crop centre in the input."""
import math
import re


def layers(raw):
    result = []
    if not isinstance(raw, list) or len(raw) > 8:
        raise ValueError("Допустимо до восьми слоёв.")
    for item in raw:
        grid, cell = int(item["grid"]), int(item["cell"])
        asset = item.get("asset", "")
        if grid not in (1, 2, 3, 4, 6, 8) or not 0 <= cell < grid or not re.fullmatch("[a-f0-9]{32}|", asset):
            raise ValueError("Проверьте маску и файл слоя.")
        layer = dict(grid=grid, cell=cell, asset=asset, name=str(item.get("name", ""))[:100])
        for key, default, low, high in (("x", 50, 0, 100), ("y", 50, 0, 100), ("zoom", 100, 10, 1200),
                                        ("offset", 0, 0, 864000)):
            value = float(item.get(key, default))
            if not math.isfinite(value) or not low <= value <= high:
                raise ValueError("Проверьте параметры слоя.")
            layer[key] = value
        result.append(layer)
    return result


def compose(picture, frame, width, height):
    graph = [picture + "[base0]"]
    inputs = []
    for i, layer in enumerate(frame["layers"]):
        grid, cell = layer["grid"], layer["cell"]
        cols = 1 if grid <= 3 else 2
        rows = grid // cols
        # Adjacent even boundaries prevent chroma seams for 1080 / 4 and 640 / 3.
        def bounds(size, index, count):
            return [round(size * n / count / 2) * 2 for n in (index, index + 1)]
        x, right = bounds(width, cell % cols, cols)
        y, bottom = bounds(height, cell // cols, rows)
        w, h = right - x, bottom - y
        src = 0
        if layer["asset"]:
            src = 1 + len(inputs) // 4
            inputs.extend(["-ss", str(layer["offset"]), "-i", str(layer["path"])])
        scale = 100 / max(100, layer["zoom"])
        shrink = min(1, layer["zoom"] / 100)
        dw, dh = round(w * shrink / 2) * 2, round(h * shrink / 2) * 2
        x, y = x + (w - dw) // 2, y + (h - dh) // 2
        graph.append(f"[{src}:V:0]setpts=PTS-STARTPTS,crop=w='max(2,min(iw,ih*{w}/{h})*{scale})':"
                     f"h='max(2,min(ih,iw*{h}/{w})*{scale})':x=iw*{layer['x']}/100-ow/2:"
                     f"y=ih*{layer['y']}/100-oh/2,scale={dw}:{dh},setsar=1[mask{i}]")
        graph.append(f"[base{i}][mask{i}]overlay={x}:{y}:eof_action=pass[base{i+1}]")
    return ";".join(graph) + f";[base{len(frame['layers'])}]setsar=1", inputs
