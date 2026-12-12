# MachiGo

App de viajes en **moto y carro** para Machiques de Perijá: los pasajeros piden un viaje, los conductores lo aceptan y todo se ve en el mapa en tiempo real. Tiene cupones, pago en efectivo ($ o Bs) o Pago Móvil, y un panel de administración.

Es una **PWA**: se abre desde el navegador y se instala en Android y iPhone con "Agregar a pantalla de inicio".

## Carpetas

| Carpeta | Qué tiene |
|---|---|
| `app/` | La app (HTML, CSS y JavaScript, sin compilar). Es lo que se publica en GitHub Pages. |
| `supabase/migrations/` | Las tablas, reglas de seguridad y funciones de la base de datos en Supabase. |
| `marca/` | El logo en SVG y PNG. |
| `prototipo/` | El primer prototipo de prueba (sin base de datos). |

## Cómo funciona

- **Base de datos:** Supabase (plan gratis). El precio, los cupones y los cambios de estado del viaje se calculan en el servidor; las reglas RLS hacen que cada persona vea solo lo suyo.
- **Mapa:** OpenStreetMap con Leaflet.
- **Tiempo real:** Supabase Realtime, con una revisión cada 15 segundos por si se cae la conexión.
- **Publicación:** cada cambio en `app/` que llega a `main` se publica solo en GitHub Pages (ver `.github/workflows/pages.yml`).

## Configuración

`app/config.js` tiene la URL del proyecto de Supabase y su clave *publishable*. Esa clave es pública a propósito: lo que cada usuario puede hacer lo controlan las reglas de la base de datos.

## Probar en tu computadora

```bash
cd app
python3 -m http.server 8000
```

Luego abre http://localhost:8000 (el GPS funciona en `localhost`).

## Licencias

Usa [Leaflet](https://leafletjs.com) (BSD-2) y [supabase-js](https://github.com/supabase/supabase-js) (MIT); sus licencias están en `app/vendor/`. Datos del mapa © colaboradores de OpenStreetMap.
