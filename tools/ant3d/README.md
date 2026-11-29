# Mascota 3D de DOMI

- `assets/mascota-vidrio.glb`: modelo original (cristal, ojos, lentes, antenas).
- `tools/ant3d/ant3d.src.js`: motor que la carga y anima (materiales de cristal, parpadeo, antenas, mirada, giro, boca sonriente y marca verde).

Para regenerar los archivos de la app:

```bash
npm i --no-save three@0.170.0 esbuild@0.24.0
npx esbuild tools/ant3d/ant3d.src.js --bundle --minify --format=iife --target=es2020 --legal-comments=eof --outfile=www/vendor/ant3d.js
python3 -c "import base64;b=open('assets/mascota-vidrio.glb','rb').read();open('www/vendor/hormiga-glb.js','w').write('window.DOMI_ANT_GLB=\"'+base64.b64encode(b).decode()+'\";\n')"
```
