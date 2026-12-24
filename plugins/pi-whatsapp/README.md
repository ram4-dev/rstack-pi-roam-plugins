# WhatsApp

Tu WhatsApp en la barra de Pi Roam, con una IA que resume tus chats y propone respuestas. Cada persona ve solo el suyo.

**Viene apagado.** Para usarlo, encendé **WhatsApp** en Plugins.

> **No es una app oficial.** Usa [Baileys](https://github.com/WhiskeySockets/Baileys), que se conecta como WhatsApp Web. WhatsApp puede suspender números que usen clientes así. No hagas envíos masivos ni automáticos.

## Vincular

Solo quien administra el Pi puede vincular un teléfono; después lo ve solo esa persona.

1. **WhatsApp** en la barra → **Mostrar el QR**.
2. En el teléfono: **Ajustes → Dispositivos vinculados → Vincular un dispositivo**, y escaneá.

**Si estás usando Pi en ese mismo teléfono**, vinculá con un código:

1. Escribí tu número con código de país y revisá el que muestra completo.
2. **Pedir un código.** Aparece en Pi: no te lo manda nadie.
3. En WhatsApp: **Dispositivos vinculados → Vincular un dispositivo → Vincular con el número de teléfono**, y escribilo. Sirve unos tres minutos.

Llega lo que el teléfono decida entregar, no todo el historial. **Pedirle más antiguos al teléfono**, arriba de un chat, trae de a 50 mensajes si está prendido y con internet.

## Uso

- **Chats:** todos, los que te esperan, no leídos, grupos o archivados. El número de la barra son los que te esperan.
- **Te esperan:** los chats donde la última palabra no es tuya, y los grupos que te nombraron o te respondieron, aunque estén silenciados. No cuentan los archivados, las personas silenciadas ni lo de hace más de 30 días. Se van al contestar, también con una reacción o desde el teléfono, o con **No espera respuesta** (✓), hasta que escriban de nuevo.
- **Buscar:** nombres y mensajes, sin importar tildes. Solo en lo que hay en Pi.
- **Mirar un chat no avisa que lo leíste.** Queda sin leer hasta que contestes o toques **Marcar como leído**; ahí le llega a quien te escribió, si tenés activadas las confirmaciones de lectura.
- **Archivar y silenciar** cambian también en el teléfono, y al revés. Silenciar es para siempre, hasta que lo saques.
- **Fotos, videos, audios y documentos** se bajan al verlos o tocarlos, hasta 100 MB.
- **Responder** cita un mensaje. **Enter** envía y **Shift + Enter** baja de línea; en el celular, solo envía el botón.
- **Teclas:** `/` busca, `j` y `k` recorren los chats.

**Todavía no:** enviar archivos o audios, reaccionar, editar, empezar un chat nuevo, estados, canales ni llamadas.

## IA

- **En un chat:** **IA** → resumir, proponer una respuesta o preguntar algo.
- **En todos:** el ícono de estrellas junto a la búsqueda → qué tenés pendiente, o una pregunta.
- **Nunca envía nada.** Una respuesta propuesta pasa al cuadro de mensaje solo si lo pedís, y la enviás vos.
- **Qué sale de Pi:** al preguntar, parte de esos chats va al proveedor del modelo elegido (hasta unas 24.000 letras). Si no preguntás, nada.
- **Con qué modelo:** cualquiera de los que usan tus sesiones en ese espacio, y cuenta en su mismo consumo. No sirven los proveedores con dirección, encabezados o modelos configurados a mano.
- No escucha audios ni mira fotos.

## Si algo falla

| Dice | Qué hacer |
| --- | --- |
| El código venció | Pedir otro, o **Mostrar el QR** otra vez |
| WhatsApp no quiso dar un código | Probar con el QR. Si sigue, copiá **Detalles** y pasáselo a quien te ayude: no lleva tu número |
| Demasiados intentos | Esperar. Pi no deja pedir otro por media hora; el QR sigue disponible |
| Tu cuenta pide una llave de acceso | Todavía no se puede vincular esa cuenta: Baileys no completa ese paso |
| Tu teléfono desvinculó este dispositivo | Vincular de nuevo. Pasa si lo quitás en el teléfono o si este pasa mucho tiempo sin usarse |
| WhatsApp no lo confirmó | El mensaje pudo salir o no: miralo en el teléfono antes de repetirlo. Pi nunca reenvía solo |
| WhatsApp no acepta este dispositivo | Revisá tu cuenta en el teléfono antes de insistir |
| WhatsApp pide una versión más nueva | Actualizar el plugin. También lo dice si la copia la hizo una versión posterior de este plugin: no se borra nada |
| No se pudo usar la bóveda | **Probar ahora**. Vincular de nuevo descarta la copia anterior |

## Qué se guarda y dónde

- **Las claves del dispositivo:** cifradas, junto a la copia. La clave que las abre está en la bóveda de Pi.
- **Los chats y archivos:** una copia **sin cifrar** en la carpeta de caché de Pi, fuera de su copia de seguridad. Hasta 200.000 mensajes y 300 MB de archivos.
- **Un mensaje eliminado para todos** también se borra de la copia.
- **Agentes:** no tienen ninguna herramienta de WhatsApp. **Uno con terminal en el equipo donde corre Pi podría leer la copia:** no le des esa máquina.

## Instalar

```sh
pi-roam plugin install ./pi-whatsapp
```

No necesita `npm install`. **Actualizar desde 0.1.2 no pide vincular de nuevo,** y volver a 0.1.2 tampoco. **Antes de desinstalarlo, desvinculá el teléfono** desde la rueda: así se borran la copia y las claves.

## Desarrollo

```sh
npm ci --ignore-scripts
npm run check
npm test
CHROMIUM_BIN=/ruta/a/chromium npm run test:browser
npm run bench           # cuánto cuestan la lista, la búsqueda y el número de la barra
npm run vendor          # rehace vendor/ con lo que fija package-lock.json
npm run vendor:check    # comprueba que vendor/ salga de ahí, byte por byte
```

Cómo está hecho y por qué: [DESIGN.md](DESIGN.md).
