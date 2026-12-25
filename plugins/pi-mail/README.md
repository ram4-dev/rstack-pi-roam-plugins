# Mail

Tu correo de Gmail y de iCloud en la barra de Pi Roam. Lee, ordena, contesta y envía.

**Viene apagado.** Para usarlo, encendé **Mail** en Plugins.

## Uso

- **Entrar:** **Correo** en la barra. El número son los que necesitan tu atención; `!`, que una cuenta te necesita.
- **Bandeja:** todas las cuentas juntas o una. Cada una lleva su letra, su color y su nombre.
- **Necesitan tu atención, Sin leer:** arriba de la bandeja. Necesita tu atención lo importante que no abriste; cada fila dice por qué. Sale al abrirlo, en Pi o en otra app, y vuelve si lo marcás como no leído. **Listo** (✓) lo saca sin abrirlo.
- **Avisarme de este remitente:** **Siempre** o **Nunca**, debajo del asunto de cada mail. Se deshace tocándolo otra vez.
- **Con [Inbox](../pi-inbox/README.md)** encendido, Correo se ve ahí y no tiene entrada propia. Vuelve si una cuenta te necesita o si te espera un borrador de un agente.
- **Dirección:** cada conversación dice a cuál de tus direcciones llegó. Dentro de una cuenta se puede filtrar por ellas.
- **Carpetas:** Bandeja, Destacados, Borradores, Enviados, Archivados, Spam y Papelera se llaman igual en todas. Debajo van las etiquetas de Gmail y las carpetas de iCloud.
- **Abrir:** cada conversación, en una pestaña; en el celular, a pantalla completa.
- **Desde la lista:** al acercarte a una fila, archivar y borrar aparecen donde estaba la hora.
- **Acciones:** archivar, mover a la papelera, no leído, destacar, etiquetar (Gmail) o mover (iCloud). Archivar, borrar y mover se deshacen por unos segundos. Nada se borra para siempre desde acá.
- **Contestar:** **Responder**, **A todos** y **Reenviar** están debajo de cada mensaje abierto. Se escribe ahí mismo. Sale desde la dirección a la que te escribieron, y se puede cambiar por otra tuya en **Desde**. **Escribir**, arriba de la bandeja, empieza uno nuevo; con varias cuentas y sin una elegida, hay que decir desde cuál.
- **Enviar:** solo cuando tocás **Enviar**. Espera 10 segundos, con **Deshacer** a la vista. Si cerrás la página, sale igual; si Pi se reinicia en ese rato, no sale y lo dice.
- **Desde un alias o tu dominio:** la primera vez pregunta, porque recién al enviar se sabe si Gmail o Apple lo respetan. Si salió desde otra dirección, te avisa y no la vuelve a elegir sola.
- **Borradores:** se guardan solos en Pi mientras escribís. Siguen en su conversación y en **Borradores**, también desde otro equipo. Los de Pi no se ven en Gmail ni en Mail de Apple.
- **A quién va:** la dirección se muestra siempre, no solo el nombre. Avisa si un mail pide la respuesta en otra dirección que la de quien lo mandó, y si una dirección usa letras de otro alfabeto. Sugiere solo a quienes ya les escribiste.
- **La cita** va como texto, sin las imágenes ni el formato del original, y se puede sacar. **Adjuntos:** hasta 14 MB en total; al reenviar, van los del original.
- **Tu nombre** en lo que enviás es el que usaste la última vez desde esa cuenta. Si nunca enviaste nada desde ella, va solo la dirección.
- **Imágenes:** aparecen solas, bajadas por Pi. Quien mandó el mail puede saber que se abrió y ver la dirección de internet desde donde corre Pi: si corre en tu casa, la de tu casa. No ve el equipo ni el navegador con que lo leés. Las de un píxel, hechas para avisar, no se piden. En Spam hay que tocar **Mostrar imágenes**, y también si tardan más de 3 segundos y moverían los botones que estás viendo.
- **Buscar:** al instante en lo que Pi tiene. **Buscar en todo el correo** le pregunta al servidor.
- **Teclas:** `j` `k` recorren, `Enter` abre, `e` archiva, `#` a la papelera, `u` no leído, `s` destaca, `/` busca, `r` responde, `a` a todos, `f` reenvía, `c` escribe uno nuevo.

## Conectar una cuenta

Solo quien administra el Pi puede agregar una; después la ve solo esa persona. En Correo, la rueda → **Agregar una cuenta**.

### iCloud, también con dominio propio

Una sola conexión trae lo de @icloud.com y lo de tu dominio.

1. En [tu cuenta de Apple](https://account.apple.com/account/manage), **Inicio de sesión y seguridad → Contraseñas específicas de apps**, creá una. Pide [autenticación de dos factores](https://support.apple.com/102654).
2. En Pi, **iCloud**. Escribí tu dirección **@icloud.com** principal: ni un alias ni la de tu dominio.
3. Pegá la contraseña y **Conectar**.

En **Dominio propio, alias y nombre** poné tus otras direcciones, una por línea: así cada mail dice a cuál llegó, y podés escribir desde ellas.

### Gmail

1. Con esa cuenta, abrí [contraseñas de aplicación](https://myaccount.google.com/apppasswords) y creá una. Pide verificación en dos pasos.
2. En Pi, **Gmail**. Escribí tu dirección.
3. Pegá las 16 letras, con o sin espacios, y **Conectar**.

[Google no muestra la opción](https://support.google.com/accounts/answer/185833) si la verificación en dos pasos está apagada o usa solo llaves de seguridad, en cuentas de trabajo o estudio, y con Protección Avanzada.

**Con tu propia app de Google.** Solo si ya tenés una: **Usar mi propia app de Google**, al pie. Se crea en el [modo Personal](https://console.cloud.google.com/auth/overview/personal), como **Desktop app**. La última página de Google no carga, y es lo esperado: se copia su dirección entera y se pega en Pi.

## Si algo falla

| Dice | Qué hacer |
| --- | --- |
| Apple o Google rechazó la dirección o la contraseña | Creá otra contraseña para apps en esa misma cuenta y **Volver a ingresar**. Se anulan todas al cambiar la de tu cuenta ([Apple](https://support.apple.com/102654), [Google](https://support.google.com/accounts/answer/185833)) |
| Esto no parece una contraseña de aplicación | Pegaste otra, quizás la de tu cuenta. Avisa antes de enviarla; **Probar igual** la manda |
| Demasiados intentos | Esperá un rato. Insistir lo alarga |
| El servicio no está disponible | No es tu contraseña. Vuelve a intentar sola |
| El permiso de Google ya no vale | Solo con tu propia app. [Termina](https://developers.google.com/identity/protocols/oauth2#expiration) al cambiar tu contraseña o tras seis meses sin uso |
| No hay conexión | Vuelve a intentar sola, cada vez más espaciado. Lo que ya está se puede leer; lo que hagas sale cuando vuelva |
| El certificado no es válido | No se envió tu contraseña. Puede haber algo en el medio de tu red |

| No salió | Dice por qué. El mail sigue ahí: corregilo y volvé a enviar. No le llegó a nadie |
| No se sabe si salió | Pi le entregó el mail al servidor y se cortó antes de la respuesta. No se reenvía solo. Fijate en Enviados o preguntá; **Enviar de nuevo** puede hacer que llegue dos veces |
| El servidor no deja escribir desde esa dirección | En iCloud, la dirección tiene que estar en tu cuenta de Apple. Elegí otra en **Desde** |
| Salió desde otra dirección | Gmail la cambió por la principal. Agregala en su configuración, en **Enviar correo como** |

**Detalles**, junto al error, tiene un código para copiar y pasarle a quien te ayude: no lleva tu dirección, tu contraseña ni lo que dijo el servidor.

## Qué necesita tu atención

Lo que no abriste y cumple una de estas, en este orden:

| Motivo | Cuándo |
| --- | --- |
| Pediste que te avise | Elegiste **Siempre** para ese remitente |
| Respondieron tu mail | Te contestan en un hilo donde escribiste |
| Te escribió una persona | Le escribiste alguna vez, o parece una persona: su dirección es su nombre, usa Gmail o iCloud, o escribe desde su programa de correo |
| Importante según Gmail | Gmail lo marca, aunque sea un aviso, un boletín o una copia |

**No entra:** un remitente que pusiste en **Nunca**, el correo no deseado, y las copias, los avisos y los boletines que Gmail no marca. Siguen en la bandeja.

**Primer contacto:** nunca le escribiste y no es seguro que sea una persona. No suma, y está al pie de **Necesitan tu atención** hasta que lo abras.

Al instalar o conectar una cuenta entra lo de los últimos 7 días. Después, cada mail queda hasta que lo abras, o 30 días.

**En qué se puede equivocar:**
- **iCloud no marca lo importante.** Un aviso del banco o un turno que llega ahí no entra solo: elegí **Siempre** para ese remitente.
- Gmail puede marcar algo que no te importa, o no marcar algo que sí. **Nunca** y **Siempre** lo corrigen.
- Un servicio que firma con nombre y apellido, desde una dirección con ese nombre, puede pasar por persona.
- Una persona que escribe desde una dirección genérica (`info@`), o que manda tres mails distintos sin respuesta, puede quedar como primer contacto o solo en la bandeja.

### Medirlo en tu correo

Muestra cuántas conversaciones hay por motivo en los últimos 2, 7 y 30 días, sin direcciones, nombres ni asuntos. Con el Node que trae Pi, en `plugins/pi-mail`:

```sh
npm run medir -- /ruta/a/la/carpeta/index.db
```

No escribe en esa base: hace una copia en la carpeta temporal y la borra al terminar. Si es de una versión anterior, estima lo que falta y lo avisa.

## Qué se guarda y dónde

- **Contraseñas y permisos:** en la bóveda de Pi. No vuelven a la página, ni a un agente, ni a un registro.
- **El correo:** una copia en la carpeta de caché de Pi, fuera de su copia de seguridad y sin cifrar. Se rehace sola.
- **Cuánto:** los 10.000 más nuevos de la bandeja y 1.000 de cada otra carpeta; **Traer más antiguos** suma de a 500. Hasta 50 MB de mensajes abiertos y 200 MB de adjuntos: salen los que hace más no se usan.
- **Agentes:** no tienen ninguna herramienta de correo. Con [Agent access](../pi-agent-access/README.md), uno lee solo lo que le abras.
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
