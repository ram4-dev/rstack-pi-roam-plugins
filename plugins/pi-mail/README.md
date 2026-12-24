# Mail

Tu correo de Gmail y de iCloud en la barra de Pi Roam. Esta versión lee y ordena; todavía no envía.

**Viene apagado.** Para usarlo, encendé **Mail** en Plugins.

## Uso

- **Entrar:** **Correo** en la barra. El número son los no leídos; `!`, que una cuenta te necesita.
- **Bandeja:** todas las cuentas juntas o una. Cada una lleva su letra, su color y su nombre.
- **Dirección:** cada conversación dice a cuál de tus direcciones llegó. Dentro de una cuenta se puede filtrar por ellas.
- **Carpetas:** Bandeja, Destacados, Borradores, Enviados, Archivados, Spam y Papelera se llaman igual en todas. Debajo van las etiquetas de Gmail y las carpetas de iCloud.
- **Abrir:** cada conversación, en una pestaña; en el celular, a pantalla completa.
- **Acciones:** archivar, mover a la papelera, no leído, destacar, etiquetar (Gmail) o mover (iCloud). Archivar, borrar y mover se deshacen por unos segundos. Nada se borra para siempre desde acá.
- **Buscar:** al instante en lo que Pi tiene. **Buscar en todo el correo** le pregunta al servidor.
- **Teclas:** `j` `k` recorren, `Enter` abre, `e` archiva, `#` a la papelera, `u` no leído, `s` destaca, `/` busca.

## Conectar una cuenta

Solo quien administra el Pi puede agregar una; después la ve solo esa persona. En Correo, la rueda → **Agregar una cuenta**.

### iCloud, también con dominio propio

Una sola conexión trae lo de @icloud.com y lo de tu dominio.

1. En [tu cuenta de Apple](https://account.apple.com), **Inicio de sesión y seguridad → Contraseñas específicas de apps**, creá una. Hace falta la [autenticación de dos factores](https://support.apple.com/en-us/102654).
2. En Pi, **iCloud**. Escribí tu dirección **@icloud.com**, no la de tu dominio, y pegá esa contraseña.
3. En **Otras direcciones**, una por línea, poné las de tu dominio y tus alias.

### Gmail

Google pide una «app» tuya, que solo sirve para la cuenta que la crea. Se hace una vez por cada Gmail.

1. Con esa cuenta, abrí el [modo Personal de Google](https://console.cloud.google.com/auth/overview/personal). Elegí **Desktop app**, aceptá y copiá el ID y el secreto: el secreto no se vuelve a mostrar.
2. En Pi, **Gmail**: tu dirección, el ID y el secreto. **Seguir**.
3. **Abrir Google** y permití el acceso, con todas las casillas.
4. La última página no carga: es lo esperado. Copiá su dirección entera, pegala en Pi y **Conectar**.

## Si algo falla

| Dice | Qué hacer |
| --- | --- |
| Apple rechazó la contraseña | Tiene que ser una específica de app. [Se anulan todas](https://support.apple.com/en-us/102654) al cambiar la de tu cuenta de Apple: creá otra y **Volver a ingresar** |
| El permiso de Google ya no vale | [Termina](https://developers.google.com/identity/protocols/oauth2#expiration) al cambiar tu contraseña o tras seis meses sin uso. **Volver a ingresar**, con el ID y el secreto vacíos |
| No hay conexión | Vuelve a intentar sola, cada vez más espaciado. Lo que ya está se puede leer; lo que hagas sale cuando vuelva |
| El certificado no es válido | No se envió tu contraseña. Puede haber algo en el medio de tu red |

## Qué se guarda y dónde

- **Contraseñas y permisos:** en la bóveda de Pi. No vuelven a la página, ni a un agente, ni a un registro.
- **El correo:** una copia en la carpeta de caché de Pi, fuera de su copia de seguridad y sin cifrar. Se rehace sola.
- **Cuánto:** los 10.000 más nuevos de la bandeja y 1.000 de cada otra carpeta; **Traer más antiguos** suma de a 500. Hasta 50 MB de mensajes abiertos y 200 MB de adjuntos: salen los que hace más no se usan.
- **Agentes:** no tienen ninguna herramienta de correo.
- **Un agente con terminal en el equipo donde corre Pi podría leer esa copia.** No le des esa máquina.

## Instalar

```sh
pi-roam plugin install ./pi-mail
```

No necesita `npm install`, aunque tras actualizarlo la página de plugins diga «needs install».

**Antes de desinstalarlo, quitá las cuentas:** así se borran la copia y las contraseñas. Si no, quedan guardadas por si lo reinstalás.

## Desarrollo

```sh
npm install --ignore-scripts
npm run check
npm test                # DOVECOT y DOVECOT_MAIL suman las pruebas contra un Dovecot local (test/dovecot.test.ts)
CHROMIUM_BIN=/ruta/a/chromium npm run test:browser
npm run vendor          # rehace vendor/ tras cambiar una versión en package.json
```

Cómo está hecho y por qué: [DESIGN.md](DESIGN.md).
