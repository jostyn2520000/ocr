# Inventario OCR - listo para subir gratis

Esta app permite:
- tomar o subir una foto de la etiqueta de un equipo
- leer texto con OCR usando Tesseract.js
- proponer marca, modelo, serie y MAC
- corregir manualmente los campos
- guardar en una tabla local del navegador
- exportar a CSV

## 1) Instalar dependencias
```bash
npm install
```

## 2) Ejecutar en local
```bash
npm run dev
```

## 3) Generar build
```bash
npm run build
```

## 4) Subir gratis a Vercel
### Opción web
1. Crea una cuenta en Vercel
2. Sube este proyecto a GitHub
3. En Vercel usa "Add New Project"
4. Importa el repositorio
5. Framework: Vite
6. Build command: `npm run build`
7. Output directory: `dist`
8. Deploy

### Opción CLI
```bash
npm i -g vercel
vercel --prod
```

## 5) Subir gratis a Netlify
### Opción web
1. Crea cuenta en Netlify
2. Sube este proyecto a GitHub
3. En Netlify elige importar desde Git
4. Build command: `npm run build`
5. Publish directory: `dist`
6. Deploy

### Opción CLI
```bash
npm install netlify-cli -g
netlify init
netlify deploy --build --prod
```

## Notas
- Esta versión guarda datos en localStorage del navegador.
- Si luego quieres base real, puedes conectar Firebase o Supabase.
