# src/ 를 한 파일짜리 dist/index.html 로 묶고, 사진(img/*.webp)은 dist/img/ 로 복사한다 (GitHub Pages·미리보기용).
import re, pathlib, shutil
root = pathlib.Path(__file__).resolve().parent.parent
src = root / 'src'
html = (src / 'index.html').read_text(encoding='utf-8')
html = html.replace('<link rel="stylesheet" href="style.css">', '<style>\n' + (src / 'style.css').read_text(encoding='utf-8') + '\n</style>')
html = re.sub(r'<script src="([\w.]+)"></script>', lambda m: '<script>\n' + (src / m.group(1)).read_text(encoding='utf-8') + '\n</script>', html)
out = root / 'dist'; out.mkdir(exist_ok=True)
(out / 'index.html').write_text(html, encoding='utf-8')
print('dist/index.html', len(html), 'bytes')
img = out / 'img'
if img.exists(): shutil.rmtree(img)
img.mkdir()
n = 0
for f in sorted([*(root / 'img').glob('*.webp'), *(root / 'img').glob('*.jpg')]):
    shutil.copy2(f, img / f.name); n += 1
print('dist/img', n, 'files')
