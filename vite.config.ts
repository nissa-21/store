import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import {defineConfig} from 'vite';

export default defineConfig(() => {
  return {
    base: './',
    build: {
      rollupOptions: {
        input: {
          main: path.resolve(__dirname, 'index.html'),
          admin: path.resolve(__dirname, 'admin.html'),
          presupuesto: path.resolve(__dirname, 'presupuesto.html'),
          terminos: path.resolve(__dirname, 'terminos.html'),
          terminosCondicionesHtml: path.resolve(__dirname, 'terminos-y-condiciones.html'),
          notFound: path.resolve(__dirname, '404.html'),
        },
      },
    },
    plugins: [
      react(),
      tailwindcss(),
      {
        name: 'rewrite-routes',
        configureServer(server) {
          // Endpoint para leer cuerpo JSON de peticiones
          const parseBody = (req: any): Promise<any> => {
            return new Promise((resolve) => {
              let body = '';
              req.on('data', (chunk: Buffer) => {
                body += chunk.toString();
              });
              req.on('end', () => {
                try {
                  resolve(body ? JSON.parse(body) : {});
                } catch {
                  resolve({});
                }
              });
            });
          };

          // Middleware para APIs del Administrador NISSA
          server.middlewares.use(async (req, res, next) => {
            const url = req.url || '';

            // 1. Guardar imagen en la carpeta /fotos del disco local
            if (url === '/api/save-image' && req.method === 'POST') {
              try {
                const fs = await import('fs');
                const pathMod = await import('path');
                const data = await parseBody(req);
                let { filename, dataUrl } = data;
                if (!filename || !dataUrl) {
                  res.statusCode = 400;
                  res.setHeader('Content-Type', 'application/json');
                  res.end(JSON.stringify({ ok: false, error: 'Faltan parámetros filename o dataUrl' }));
                  return;
                }

                // Sanitizar nombre de archivo
                filename = pathMod.basename(filename).replace(/[^a-zA-Z0-9._-]/g, '_');
                if (!/\.(jpe?g|png|webp|gif)$/i.test(filename)) {
                  filename += '.jpg';
                }

                const base64Data = dataUrl.replace(/^data:image\/[a-zA-Z+]+;base64,/, '');
                const filePath = pathMod.join(__dirname, filename);
                fs.writeFileSync(filePath, Buffer.from(base64Data, 'base64'));

                res.statusCode = 200;
                res.setHeader('Content-Type', 'application/json');
                res.end(JSON.stringify({ ok: true, filename, path: `/${filename}` }));
                return;
              } catch (err: any) {
                res.statusCode = 500;
                res.setHeader('Content-Type', 'application/json');
                res.end(JSON.stringify({ ok: false, error: err.message }));
                return;
              }
            }

            // 2. Guardar catálogo products.js en el disco local
            if (url === '/api/save-products' && req.method === 'POST') {
              try {
                const fs = await import('fs');
                const pathMod = await import('path');
                const data = await parseBody(req);
                const { code } = data;
                if (!code || typeof code !== 'string') {
                  res.statusCode = 400;
                  res.setHeader('Content-Type', 'application/json');
                  res.end(JSON.stringify({ ok: false, error: 'Código de products.js no proporcionado' }));
                  return;
                }
                const prodPath = pathMod.resolve(__dirname, 'products.js');
                fs.writeFileSync(prodPath, code, 'utf-8');
                res.statusCode = 200;
                res.setHeader('Content-Type', 'application/json');
                res.end(JSON.stringify({ ok: true }));
                return;
              } catch (err: any) {
                res.statusCode = 500;
                res.setHeader('Content-Type', 'application/json');
                res.end(JSON.stringify({ ok: false, error: err.message }));
                return;
              }
            }

            // 3. Guardar cotizador cotizador-data.js en el disco local
            if (url === '/api/save-cotizador' && req.method === 'POST') {
              try {
                const fs = await import('fs');
                const pathMod = await import('path');
                const data = await parseBody(req);
                const { code } = data;
                if (!code || typeof code !== 'string') {
                  res.statusCode = 400;
                  res.setHeader('Content-Type', 'application/json');
                  res.end(JSON.stringify({ ok: false, error: 'Código de cotizador-data.js no proporcionado' }));
                  return;
                }
                const cotiPath = pathMod.resolve(__dirname, 'cotizador-data.js');
                fs.writeFileSync(cotiPath, code, 'utf-8');
                res.statusCode = 200;
                res.setHeader('Content-Type', 'application/json');
                res.end(JSON.stringify({ ok: true }));
                return;
              } catch (err: any) {
                res.statusCode = 500;
                res.setHeader('Content-Type', 'application/json');
                res.end(JSON.stringify({ ok: false, error: err.message }));
                return;
              }
            }

            // 3b. Guardar configuración estética site-config.js en el disco local
            if (url === '/api/save-site-config' && req.method === 'POST') {
              try {
                const fs = await import('fs');
                const pathMod = await import('path');
                const data = await parseBody(req);
                const { code } = data;
                if (!code || typeof code !== 'string') {
                  res.statusCode = 400;
                  res.setHeader('Content-Type', 'application/json');
                  res.end(JSON.stringify({ ok: false, error: 'Código de site-config.js no proporcionado' }));
                  return;
                }
                const cfgPath = pathMod.resolve(__dirname, 'site-config.js');
                fs.writeFileSync(cfgPath, code, 'utf-8');
                res.statusCode = 200;
                res.setHeader('Content-Type', 'application/json');
                res.end(JSON.stringify({ ok: true }));
                return;
              } catch (err: any) {
                res.statusCode = 500;
                res.setHeader('Content-Type', 'application/json');
                res.end(JSON.stringify({ ok: false, error: err.message }));
                return;
              }
            }

            // 3c. Guardar versión de caché version.json en el disco local
            if (url === '/api/save-version' && req.method === 'POST') {
              try {
                const fs = await import('fs');
                const pathMod = await import('path');
                const data = await parseBody(req);
                const version = String(data?.version || Date.now());
                const verPath = pathMod.resolve(__dirname, 'version.json');
                fs.writeFileSync(verPath, JSON.stringify({ version }, null, 2) + '\n', 'utf-8');
                res.statusCode = 200;
                res.setHeader('Content-Type', 'application/json');
                res.end(JSON.stringify({ ok: true, version }));
                return;
              } catch (err: any) {
                res.statusCode = 500;
                res.setHeader('Content-Type', 'application/json');
                res.end(JSON.stringify({ ok: false, error: err.message }));
                return;
              }
            }

            // Reescrituras de rutas amigables (sin depender de ausencia de query strings)
            const [reqPath, reqQuery] = (req.url || '').split('?');
            const reqQs = reqQuery ? `?${reqQuery}` : '';
            if (reqPath === '/terminos-y-condiciones' || reqPath === '/terminos-y-condiciones/') {
              req.url = `/terminos-y-condiciones.html${reqQs}`;
            } else if (reqPath === '/admin' || reqPath === '/admin/') {
              req.url = `/admin.html${reqQs}`;
            } else if (reqPath === '/presupuesto' || reqPath === '/presupuesto/') {
              req.url = `/presupuesto.html${reqQs}`;
            } else if (/^\/p\/[a-zA-Z0-9_-]+/.test(reqPath)) {
              const quoteId = reqPath.replace(/^\/p\//, '').replace(/\/.*$/, '');
              req.url = `/presupuesto.html?q=${encodeURIComponent(quoteId)}`;
            } else if (reqPath.startsWith('/producto/')) {
              req.url = `/index.html${reqQs}`;
            }
            next();
          });
        },
        configurePreviewServer(server) {
          server.middlewares.use((req, _res, next) => {
            const [reqPath, reqQuery] = (req.url || '').split('?');
            const reqQs = reqQuery ? `?${reqQuery}` : '';
            if (reqPath === '/terminos-y-condiciones' || reqPath === '/terminos-y-condiciones/') {
              req.url = `/terminos-y-condiciones.html${reqQs}`;
            } else if (reqPath === '/admin' || reqPath === '/admin/') {
              req.url = `/admin.html${reqQs}`;
            } else if (reqPath === '/presupuesto' || reqPath === '/presupuesto/') {
              req.url = `/presupuesto.html${reqQs}`;
            } else if (/^\/p\/[a-zA-Z0-9_-]+/.test(reqPath)) {
              const quoteId = reqPath.replace(/^\/p\//, '').replace(/\/.*$/, '');
              req.url = `/presupuesto.html?q=${encodeURIComponent(quoteId)}`;
            } else if (reqPath.startsWith('/producto/')) {
              req.url = `/index.html${reqQs}`;
            }
            next();
          });
        },
        async closeBundle() {
          const fs = await import('fs');
          const pathMod = await import('path');
          const distDir = pathMod.resolve(__dirname, 'dist');
          if (!fs.existsSync(distDir)) return;
          const runtimeFiles = [
            'site-config.js',
            'cotizador-data.js',
            'products.js',
            'cotizador.js',
            'script.js',
            'reviews.js',
            'banner-nissa.jpg',
            'version.json',
            'presupuesto.css',
            'presupuestoPage.bundle.js',
            'storefrontFirebase.bundle.js',
            'adminFirebase.bundle.js',
          ];
          for (const file of runtimeFiles) {
            const src = pathMod.resolve(__dirname, file);
            const dest = pathMod.join(distDir, file);
            if (fs.existsSync(src)) {
              fs.copyFileSync(src, dest);
            }
          }
          // Copy root product/banner images into dist/ after flattening fotos/
          for (const entry of fs.readdirSync(__dirname)) {
            if (!/\.(jpe?g|png|webp|gif)$/i.test(entry)) continue;
            const src = pathMod.join(__dirname, entry);
            const dest = pathMod.join(distDir, entry);
            if (fs.statSync(src).isFile()) {
              fs.copyFileSync(src, dest);
            }
          }
          // Preserve root-absolute paths so nested routes (/p/<token>, /producto/<slug>, /admin/) never 404 assets
          for (const htmlFile of ['presupuesto.html', 'index.html', 'admin.html']) {
            const htmlPath = pathMod.join(distDir, htmlFile);
            if (!fs.existsSync(htmlPath)) continue;
            let html = fs.readFileSync(htmlPath, 'utf-8');
            html = html
              .replace(/href="\.\/presupuesto\.css"/g, 'href="/presupuesto.css"')
              .replace(/src="\.\/presupuestoPage\.bundle\.js"/g, 'src="/presupuestoPage.bundle.js"')
              .replace(/src="\.\/storefrontFirebase\.bundle\.js"/g, 'src="/storefrontFirebase.bundle.js"')
              .replace(/src="\.\/adminFirebase\.bundle\.js"/g, 'src="/adminFirebase.bundle.js"')
              .replace(/src="\.\/site-config\.js"/g, 'src="/site-config.js"')
              .replace(/href="\.\/assets\//g, 'href="/assets/')
              .replace(/src="\.\/assets\//g, 'src="/assets/');
            fs.writeFileSync(htmlPath, html, 'utf-8');
          }
        },
      },
    ],
    server: {
      port: 3000,
      host: '0.0.0.0',
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modifyâfile watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
