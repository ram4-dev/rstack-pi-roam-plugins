Última puesta al día: 14 de marzo, de noche. Lo urgente está en Pendientes.

## Servidor

- El servidor de la tienda corre en la máquina **faro**, puerto interno 4310, detrás de un proxy Caddy.
- Versión instalada: tienda 3.8.2. La 3.9.0 está probada en ensayo, pero no se instala hasta que cierre el inventario del 20 de marzo.
- Se reinicia con `faroctl restart tienda` y tarda unos 40 segundos en volver. Nunca con `kill`: el 2 de marzo dejó 14 pedidos a medio grabar.
- Los registros viven en `/srv/tienda/registros` y rotan cada 7 días. El de errores es `fallas.log`.
- La base es PostgreSQL 16. El usuario de solo lectura para consultas es `lectura_tienda`.
- Si la página da 502, mirar primero el disco: el 9 de marzo fue por `/srv` al 98 %.
- El certificado de la página se renueva solo el día 5 de cada mes. Si vence, `caddy reload` lo vuelve a pedir.
- Para entrar en mantenimiento, `faroctl cartel on`: la página muestra un aviso y los pedidos ya empezados terminan.

## Máquinas

- **faro**: 8 núcleos, 32 GB. Solo producción. Ninguna sesión de la tripulación trabaja ahí.
- **muelle**: 16 núcleos, 64 GB. Compilaciones y suites largas. Admite 4 sesiones a la vez; con 5 se quedó sin memoria el 27 de febrero.
- **boya**: 4 núcleos, 8 GB. Navegadores y capturas. El Chromium está en `/opt/chromium-131`. No corre la suite de pagos: le falta memoria.
- **ancla**: guarda las copias y la clave con que se firman las versiones. La tripulación no entra, ni para leer.
- La carpeta temporal de muelle tiene cuota de 6 GB: las pruebas van con `TMPDIR=/datos/tmp`.
- boya se apaga sola los domingos de 2 a 6 por mantenimiento del proveedor.
- Para saber si muelle tiene lugar, mirar `muelle estado` antes de abrir una sesión pesada.
- La copia de trabajo del repo en boya es de solo lectura: ahí no se hacen commits.

## Plugins

- Instalados en la tienda: `envios` 2.1.0, `cupones` 1.4.3, `resenas` 0.9.1 y `facturas` 3.0.0.
- `cupones` 1.5.0 rompe los descuentos combinados (issue tienda#212). Quedamos en 1.4.3 hasta que salga 1.5.1.
- `resenas` lo mantiene Bruno Tapia. Los cambios se le proponen por issue, nunca por PR directa.
- `envios` lee las tarifas de la planilla «Tarifas 2025» cada 6 horas. Para forzarlo: `tienda envios sincronizar`.
- `facturas` necesita el certificado fiscal, que vence el 30 de abril. Hay que renovarlo antes del 15.
- El orden de carga importa: `cupones` tiene que ir antes que `facturas`, o el total sale sin descuento.
- Para probar un plugin sin instalarlo: `tienda plugin probar ./carpeta`, siempre en ensayo.
- `resenas` 1.0 cambia el formato de los datos: antes de subirla hay que sacar una copia de su tabla.

## Pendientes

- Esperando a la dueña: si el envío gratis arranca en 60.000 o en 75.000 pesos. Se lo pregunté el 12 de marzo.
- PR tienda#231 (carrito que se vacía): lista, falta que alguien la revise en celular.
- PR tienda#228 (buscador con acentos): frenada, la prueba `buscador-lento` falla una de cada cinco veces en muelle.
- Issue tienda#219 (fotos giradas): asignado a la sesión «Fotos», sin noticias desde el 11 de marzo.
- Pasar a la 3.9.0 después del inventario, no antes del 21 de marzo. Avisar a Marta la mañana anterior.
- Borrar la rama `prueba-pagos-vieja` cuando se mergee tienda#231.

## Cómo se publica una versión

1. Todo en verde en `main`, con la suite completa en muelle (unos 22 minutos).
2. Subir la versión en `package.json` y escribir su línea en `CAMBIOS.md`, en castellano y sin tecnicismos.
3. Crear la etiqueta `v3.x.y`. La firma la pone la dueña desde ancla: nosotros no.
4. Instalar primero en ensayo (`ensayo.tienda.example`) y dejarla una noche entera.
5. En producción, solo de martes a jueves y antes de las 11. Nunca un viernes.
6. Si algo falla, volver con `faroctl rollback tienda`. Vuelve el código, pero no la base.

## Pagos

- El proveedor es Pagolisto. El modo de prueba usa la tarjeta terminada en 4242 y cualquier fecha futura.
- Los avisos de pago llegan a `/avisos/pagolisto`. Si responde algo distinto de 200, reintentan 5 veces en 24 horas.
- Las devoluciones se hacen desde su panel, a mano. Las hace Marta; la tripulación no las toca.
- El 6 de marzo hubo 3 cobros dobles por un reintento. Desde entonces cada cobro lleva `clave_unica`: no sacarla.
- La comisión es 4,1 % más 30 pesos por operación. En cuotas sube a 6,8 %.
- El límite por compra es de 900.000 pesos. Por encima, Pagolisto pide el documento del comprador.
- Los reembolsos parciales no andan con cuotas: hay que devolver todo y cobrar de nuevo.

## Copias de seguridad

- Base completa todos los días a las 3:30, hacia ancla. Se guardan 14 diarias y 6 mensuales.
- Las fotos se copian los lunes. Pesan 210 GB, por eso no van con la diaria.
- La última restauración de prueba fue el 18 de enero y tardó 47 minutos. La próxima toca en abril.
- Si una copia falla, llega un correo a la casilla de avisos con el asunto «COPIA FALLÓ». La del 8 de marzo falló por falta de lugar.
- Para restaurar un solo pedido, usar `tienda restaurar-pedido <número>`, que no pisa el resto.
- Las claves de las copias están en la caja fuerte de la dueña. No hay otra: sin ella no se pueden abrir.

## Gente

- **Marta Ledesma**, atención al público. Contesta por chat de 9 a 17. Avisarle antes de cualquier corte.
- **Bruno Tapia**, mantiene `resenas`. Vive en otro huso: contesta de noche.
- **Inés Robledo**, contadora. Aprueba cualquier cambio en `facturas`. Hay que escribirle por correo, no por chat.
- La dueña prefiere mensajes cortos, con la decisión que tiene que tomar arriba de todo.
- Nadie trabaja el 24 de marzo (feriado) ni la semana del 14 de abril.
- **Tomás Quiroga**, diseñador por encargo. Cobra por pantalla: no pedirle nada sin que la dueña lo apruebe.

## Pruebas

- Suite completa: `npm run todo`, 1.840 pruebas, unos 22 minutos en muelle. La corta es `npm run rapido`, 90 segundos.
- `buscador-lento` es inestable: depende de la hora del sistema. No reintentarla para que pase, arreglar la causa.
- Las de navegador van en boya, de a una: `npm run navegador -- --trabajadores=1`.
- La cobertura mínima es 82 %. Si baja, el CI rechaza la PR.
- Las pruebas de pagos usan un servidor falso en el puerto 5055. Si queda colgado, `fuser -k 5055/tcp`.
- Los datos inventados salen de `semillas/demo.json`: 40 productos, 12 clientes y 90 pedidos.
- Una prueba nueva que tarde más de 3 segundos va en la carpeta `lentas`, que corre solo de noche.

## Decisiones

- 3 de febrero: nada de aplicación móvil este año. La página adaptada alcanza.
- 11 de febrero: las reseñas se publican sin moderar, salvo que tengan enlaces.
- 19 de febrero: dejamos Redis. El caché va en la misma base, con vencimiento de 10 minutos.
- 1 de marzo: el buscador usa la búsqueda de PostgreSQL, sin servicio aparte. Se revisa si pasamos los 50.000 productos (hoy son 12.300).
- 7 de marzo: los precios se muestran con impuestos incluidos, también en los correos.
- 10 de marzo: no se integra otra pasarela de pago hasta junio.
- 12 de marzo: los pedidos sin pagar se cancelan a las 72 horas, no a las 48.
- 13 de marzo: no se guardan más de 2 años de registros de visitas.

## Diseño

- Color principal `#1F4E5F`; el de acción es `#E07A2F`. Nada de degradados.
- La letra es Karla para textos y Alegreya para títulos. Las dos están en `recursos/letras`, no se piden a servidores ajenos.
- Los botones miden 44 píxeles de alto como mínimo, por los celulares.
- Las capturas van en claro y en oscuro, a 1280 y a 390 de ancho.
- La dueña rechazó dos veces el carrusel de la portada. No volver a proponerlo.
- Los textos de la página hablan de «vos» y no usan signos de exclamación.
- Los íconos salen de la biblioteca Phosphor, en trazo fino. No mezclar con otros.
- Las fotos de producto van en WebP, de 1.200 píxeles de lado y menos de 180 KB cada una.
- El logo tiene una versión horizontal y una cuadrada. En celulares va siempre la cuadrada.

## Correos

- Salen por Cartero, con el remitente `hola@tienda.example`. El límite del plan es 5.000 por día y en febrero llegamos a 4.100.
- Las plantillas están en `correos/plantillas`. La de pedido confirmado es `pedido-ok.html`.
- El boletín sale el primer miércoles del mes a las 10. Lo escribe Marta y nosotros solo lo programamos.
- Los rebotes se revisan los viernes. Con más de 2 % de rebote, Cartero suspende la cuenta.
- El correo de carrito abandonado sale a las 20 horas, una sola vez. A la dueña le molestan los recordatorios insistentes.
- Los correos de prueba van a la casilla `pruebas@tienda.example`, que se vacía cada noche.
