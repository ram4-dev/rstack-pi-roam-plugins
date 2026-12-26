# Changelog

## [0.2.2]

- Con Inbox encendido, cada borrador y cada respuesta de un lector se ven ahí, con su tarjeta. El «!» de la entrada de Correo desaparece mientras tanto.

## [0.2.1]

- **Pasar al editor:** en Correo 0.6.0, un borrador pasa a tu respuesta, donde lo cambiás y lo enviás vos. No se envía desde la tarjeta. Responde al mensaje que el lector leyó, aunque después haya llegado otro; si no se sabe cuál era, lo dice. Con un Correo anterior sigue **Copiar**.

## [0.2.0]

- **El lector ya no es una sesión de Pi.** El plugin le pregunta al modelo y la conversación está dentro de Correo. No tiene herramientas que se puedan recuperar: si el plugin se actualiza, falla o se apaga, el lector se detiene.
- Un collie ya no ve el asunto de un mail, ni recibe nada por haber creado el lector en su lugar.
- Un borrador que cambia mientras lo leés no reemplaza al que estás viendo, y no se puede enviar hasta que mires el nuevo.
- Al dar acceso se puede elegir una hora para que conteste cada día.
- El aviso de sitios reconoce los cortados a propósito (`robo[.]example`), las direcciones de números y los escritos sin `https`, y el de caracteres que no se ven, muchos más.
- Un asunto larguísimo ya no rompe la entrega.
- **Si usaste 0.1, encendé 0.2 una vez, o archivá a mano las sesiones de esos lectores, antes de seguir.** Son sesiones con mensajes tuyos adentro, y si el plugin está apagado, o encendido pero no logra cargar, nada les impide usar otras herramientas. Encendido, las archiva solo; los accesos y los borradores siguen. Si nunca usaste 0.1, no hay nada que hacer.
- Cada respuesta, borrador y nota lleva una línea con lo que el lector leyó para escribirlo. La pone el plugin, no el modelo, y al collie le llega con la nota.
- Cortar se guarda aparte de todo lo demás, y si no se pudo guardar, lo dice.
- Un lector cortado o vencido queda a la vista, con sus respuestas, hasta que lo borres.
- El gasto tiene tope: 200.000 tokens por pregunta; y lo que piden un collie y la hora diaria, 24 preguntas y un millón de tokens por día en cada lector. La pantalla dice cuándo se llegó. Además, sin nada que leer no se le pregunta al modelo; y si no mirás sus respuestas, la hora diaria se apaga.
- Un lector colgado no frena a los de otra persona, y borrar uno en espera es inmediato.
- Sigue viniendo apagado.

## [0.1.2]

- Los captains ahora se llaman collies, como en su plugin (0.10.0).

## [0.1.1]

- Viene apagado hasta que se corrija: al actualizar el plugin, o si falla al cargar, un lector puede recuperar herramientas con salida.

## [0.1.0]

- Pasar una conversación de Correo a un lector, o darle carpetas y etiquetas, para vos o para un captain.
- Borradores que esperan a su persona, y notas que cruzan a un captain solo cuando las deja pasar.
- Cortar con un toque, y accesos que terminan solos.
