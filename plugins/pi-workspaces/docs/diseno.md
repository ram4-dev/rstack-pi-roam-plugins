# Diseño

## Qué es un workspace

Un lugar real del árbol, de un kind propio (`ram4.workspaces.space`), dentro de un único lugar contenedor (`ram4.workspaces.hub`):

    Root (abre con Coding) › Workspaces (abre con esta app) › Casa (abre con Coding) › captains, proyectos, sesiones

La app de Coding dibuja su barra desde el lugar más alto de la corrida que la nombra en «Opens with». Otra app en el medio corta la corrida (Pi Roam, `docs/apps.md`, «Which app draws»). Por eso, dentro de Casa, Casa es la raíz de la barra: fijadas, árbol, Archivo, «Nuevo» y toda sección de otro plugin que use el `root` que recibe. No hay filtros ni se cambia Root.

De ahí salen dos reglas: un workspace no cambia de «Opens with» ni sale del contenedor (sus Ajustes no lo ofrecen).

Descartado: un filtro de la barra (sin permisos ni máquinas por workspace), los proyectos de Coding (exigen carpeta y no cortan la corrida), y cambiar «Opens with» de Root en vez de usar un contenedor (sin el plugin, Root quedaría sin app).

## El por defecto

Es Root mismo: no hay un lugar nuevo ni se mueve nada. Su nombre, ícono y color son del plugin (`MainSpace`), así Root queda como Pi lo tiene; vacío, el nombre es la palabra del idioma de quien mira. Solo los lee quien entra en Root.

La raíz de su barra es Root, y lo que lista sesiones de ahí para abajo (Captains, fijadas, Archivo, otros plugins) trae también las de los demás. Pi no da una raíz «Root menos el contenedor», así que `main-only.ts` ubica cada fila suelta por su id y oculta la que está bajo el contenedor; mientras no lo sabe, la fila espera. Los avisos restan, en la misma lista, lo que está bajo el contenedor. Un plugin que muestra un número tiene que restar él: Working sessions 0.1.1 lo hace.

## El servidor (`spaces-server.ts`)

- Nadie crea a mano el contenedor ni un workspace: lo hace `Spaces.create`, que primero comprueba que la persona sea Editor ahí. El primero crea el contenedor. Va en fila, así dos dispositivos no crean dos.
- El id del contenedor se guarda. Si alguien lo archivó, crear lo restaura en vez de hacer otro.
- `Spaces.remove` cuenta lo que hay dentro como el servidor y como el dueño de Pi, para no pasar por alto lo privado ni lo archivado. Entre la cuenta y el borrado hay un instante en que otra persona podría crear algo ahí: Pi no ofrece un borrado con condición.

## El pie de la barra (`foot-slot.tsx`)

Pi deja reemplazar su pie, no agregarle una parte. Una copia pierde lo que otra versión de Pi, o una modificada, tenga ahí. Por eso es una parte de la barra (`CodingRailSections`), que está montada siempre, y se dibuja en un elemento propio después del pie de Pi, que encuentra por su marca `data-coding-rail-foot`. Si no está, va al final de la barra.

La fila o la columna se decide por el ancho que le dan, no por «contraída»: en el Pi oficial la barra contraída es una columna de íconos; en uno modificado se esconde entera y vuelve completa.

El contenedor se oculta del árbol de Root por su ícono (`data-spaces-hub`) y la hoja de estilos.

## Ícono y color

Son un thing fijo del workspace (`look`), así los roles de Pi deciden quién los cambia, y se publican en el resumen de su fila, así dibujar la lista no pide nada por workspace.

## Estado

Una Selection por workspace (`Asking`): sesiones trabajando, fallidas o con una respuesta sin leer. Se suman las solicitudes de la bandeja, ubicadas por su ruta.

## Celular

Al cambiar, el cajón se cierra: es un paso del historial de la página. La raíz de la app siempre muestra la pantalla de inicio de Coding, no una vista propia, así que la lista de lo que hay en el workspace entra como parte del compositor (`composerPart`, `below`).
