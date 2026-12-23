# Reward art

The rank coins and medals are 3D models, rendered in Blender by the scripts here. The apps only use the finished
WebP files in `art/`; nothing here runs in the browser.

To make them again (Python 3.13, about 10 minutes on 4 cores, no graphics card needed):

```sh
python -m venv v && v/bin/pip install bpy==5.3.1 pillow svgelements
npm pack lucide-static && tar xf lucide-static-*.tgz     # gives package/icons, the coin emblems
for c in penny nickel dime quarter half-dollar silver-dollar gold-eagle platinum; do
  v/bin/python render.py coin $c out/coin --icons package/icons
  v/bin/python render.py coin $c out/coin-spin --icons package/icons --samples 24 --size 240 --spin 24
done
for m in bronze silver gold platinum; do v/bin/python render.py medal $m out/medal; done
v/bin/python pack.py out ../../art coins
```

`--spin N` renders N frames of a turn that slows down and ends on the still. If N changes, change
`.art-spin` in `art.css` to match: the width is N x 100% and the steps are N - 1.
Colours, metals and emblems are the tables at the top of `render.py`.

`render.py` and `pack.py` are the same in LifeXP, PennyWise+ and PennyWise+ Finance.
