# Cómo subir MachiGo a Google Play (paso a paso)

## Paso 1. Generar la app con PWABuilder (en tu computadora)
1. Entra a https://www.pwabuilder.com y pega: `https://machig0.github.io/MACHIGO/app/` → **Start**.
2. Toca **Package for stores** → **Android** → **Generate Package** → **Options** (opciones) y pon:
   - **Package ID:** `com.machigo.app` (no se puede cambiar nunca después)
   - **App name:** `MachiGo` · **Launcher name:** `MachiGo`
   - **App version:** `1.0.0` · **Version code:** `1`
   - **Status bar color / Theme color:** `#065F46`
   - **Display mode:** Standalone · **Splash fade out:** 300
   - **Notification delegation:** ✅ activado (para que lleguen los avisos de viajes)
   - **Location delegation:** ✅ activado (para el GPS)
   - **Signing key:** **Create new** (nueva). Nombre y datos tuyos.
3. Descarga el .zip. Adentro vienen:
   - `MachiGo.aab` → este es el que se sube a Google Play.
   - `MachiGo.apk` → para probar en tu teléfono.
   - `assetlinks.json` → este me lo pasas a mí.
   - `signing.keystore` y `signing-key-info.txt` → **la llave de tu app**.

⚠️ **La llave (`signing.keystore` y sus claves) guárdala en DOS lugares seguros** (por ejemplo, Google Drive y un pendrive).
Si la pierdes, no podrás actualizar la app. **No me la mandes a mí ni a nadie.** Solo me pasas `assetlinks.json`.

## Paso 2. Crear la app en Google Play Console
1. **Crear app** → Nombre: `MachiGo: moto, carro y delivery` · Idioma: Español (Latinoamérica) · App · Gratis.
2. Acepta las declaraciones.
3. Llena el **Panel → Configura tu app** con lo de `ficha-machigo.md`:
   - Política de privacidad: https://machig0.github.io/MACHIGO/app/privacidad.html
   - Eliminar cuenta: https://machig0.github.io/MACHIGO/app/eliminar-cuenta.html
   - Acceso a la app: hace falta iniciar sesión → crea una cuenta de prueba para el revisor de Google y pon el correo y la clave ahí (en la Console, no en el chat).
   - Anuncios: No · Público objetivo: 18+ · Seguridad de los datos: como dice la ficha.
4. **Ficha de Play Store**: textos de `ficha-machigo.md` + imágenes de la carpeta `imagenes/`:
   - Ícono: `icono-512.png` · Gráfico de funciones: `portada-1024x500.png` · Capturas de teléfono: `captura-1` a `captura-6`.

## Paso 3. Prueba cerrada (obligatoria para cuentas personales nuevas)
1. **Pruebas → Prueba cerrada** → crea una lista de testers con **al menos 12 correos de Gmail** (conductores, socios, familia).
2. Sube `MachiGo.aab` y envía a revisión.
3. Los 12 tienen que **instalarla y mantenerla 14 días seguidos**. Después de eso Google deja pedir **Producción**.

## Paso 4. Conectar la app con la página (para que no salga la barra del navegador)
1. Después de subir el .aab: **Prueba y lanzamiento → Configuración → Integridad de la app → Firma de apps**.
2. Copia la **huella SHA-256 del certificado de la clave de firma de apps** (la de Google). Es pública, no es secreta.
3. Pásame esa huella y el `assetlinks.json` de PWABuilder. Yo los publico en `https://machig0.github.io/.well-known/assetlinks.json`.
   Para eso hace falta el repositorio público `machig0.github.io` en la cuenta MACHIG0.
