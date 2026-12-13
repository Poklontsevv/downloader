from pathlib import Path
import shutil
import subprocess
from tempfile import TemporaryDirectory
from time import sleep
import unittest
from unittest.mock import Mock

from videoport.app import create_app
from videoport.media import MediaService, MediaError
from videoport.clip_analysis import SPEECH_MODELS


class YouTubeClips(unittest.TestCase):
    @unittest.skipUnless(shutil.which("ffmpeg") and shutil.which("ffprobe"), "requires FFmpeg")
    def test_download_retry_and_project_export(self):
        with TemporaryDirectory() as tmp:
            root = Path(tmp)
            media = MediaService()
            media.inspect = Mock(return_value={"title": "Ночь в городе"})
            def download(key, quality, profile, folder, progress):
                if media.video.call_count == 1:
                    raise MediaError("Тестовый сбой")
                self.assertEqual((key, quality, profile), ("abcdefghijk", "best", "mkv"))
                progress("downloading", 40, stage="video")
                path = folder / "source.mkv"
                subprocess.run(["ffmpeg", "-v", "error", "-f", "lavfi", "-i",
                                "testsrc2=size=144x256:rate=8:duration=32", str(path)], check=True)
                return path
            media.video = Mock(side_effect=download)
            client = create_app(root, media, desktop=True, tools=root, projects=root / "Projects",
                                preferences=root / "prefs.json").test_client()
            headers = {"X-Videoport": "1"}
            def submit(action, data):
                result = client.post("/api/clip/" + action, json=data, headers=headers)
                self.assertEqual(result.status_code, 202, result.data)
                for _ in range(600):
                    state = client.get("/api/clip/state", headers=headers).get_json()
                    if not state["busy"]:
                        return state
                    sleep(.1)
                self.fail("Timed out")
            self.assertEqual(set(SPEECH_MODELS), {"large-v3"})
            data = dict(url="https://youtube.com/shorts/abcdefghijk", length=30, number=1,
                        language="ru", quality="medium", mode="fragment")
            failed = submit("analyse", data)
            self.assertEqual(failed["projectStatus"], "error")
            state = submit("analyse", {"project": failed["project"]})
            self.assertEqual(state["projectStatus"], "ready", state.get("error"))
            self.assertEqual(state["speechOptions"]["quality"], "large-v3")
            folder = root / "Projects" / failed["project"]
            self.assertEqual(Path(state["source"]), folder / "Ночь в городе.mkv")
            self.assertTrue(Path(state["source"]).exists())
            exported = submit("export", {"clips": [dict(title="Клип", segments=[dict(start=0, end=2)])]})
            self.assertFalse(exported.get("error"), exported.get("error"))
            self.assertTrue((folder / "Clips" / "Клип.mp4").is_file())
