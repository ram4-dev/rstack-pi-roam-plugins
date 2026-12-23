# Recordatorios

Pi no trae tareas programadas. Este plugin agrega el comando `remind` al socket del servidor (solo del dueño del
sistema): pone un mensaje en una sesión y su agente empieza a trabajar. La fecha la pone un timer de systemd.

`~/recordatorios/enviar <nombre>` manda `~/recordatorios/<nombre>.json`: `{ "session", "text", "id" }`. El mismo `id`
no se entrega dos veces.
