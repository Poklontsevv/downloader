import shutil
import subprocess
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest

from videoport.clips import parse_clip, render_clip, silent_ranges
from videoport.montage import tighten


class LayerTests(unittest.TestCase):
    def test_pause_and_action(self):
        parts = [dict(start=0, end=15)]
        words = [dict(start=a, end=a+2) for a in (0, 6, 13)]
        cuts = tighten(parts, words, [(4, 22)], [(2,6), (8,13)])
        self.assertTrue(any(p["start"] <= 4 <= p["end"] for p in cuts))
        self.assertFalse(any(p["start"] <= 10 <= p["end"] for p in cuts))
        self.assertTrue(all(p["end"]-p["start"] >= 1 for p in cuts))

    def test_invalid_layer(self):
        for layer in [dict(grid=5, cell=0), dict(grid=2, cell=2), dict(grid=1, cell=0, asset="../bad")]:
            with self.assertRaises(ValueError):
                parse_clip(dict(title="Test", start=0, end=3, frame=dict(layers=[layer])), 3, [])

    @unittest.skipUnless(shutil.which("ffmpeg"), "requires FFmpeg")
    def test_composite(self):
        with TemporaryDirectory() as tmp:
            folder = Path(tmp)
            src = folder / "red.mp4"
            cam = folder / "blue.mp4"
            for path, color in ((src, "red"), (cam, "blue")):
                subprocess.run(["ffmpeg","-v","error","-f","lavfi","-i",f"color={color}:size=320x180:r=10:d=3",
                                "-f","lavfi","-i","anullsrc=d=3",str(path)],check=True)
            self.assertTrue(silent_ranges(src, 3))
            layers = [dict(grid=3, cell=0, zoom=350), dict(grid=8, cell=7, asset="a"*32)]
            clip = parse_clip(dict(title="Test", start=0, end=2, frame=dict(black=True, layers=layers)), 3, [])
            clip["segments"][0]["frame"]["layers"][1]["path"] = cam
            result = render_clip(src, folder, clip, [], lambda _:None, True)
            frame = subprocess.check_output(["ffmpeg","-v","error","-i",str(result),"-frames:v","1","-pix_fmt","rgb24","-f","rawvideo","-"])
            def pixel(x,y):
                p=(y*360+x)*3
                return list(frame[p:p+3])
            self.assertGreater(pixel(100,100)[0],220)
            self.assertLess(max(pixel(100,330)),15)
            self.assertGreater(pixel(280,580)[2],220)
