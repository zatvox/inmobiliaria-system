# Fotos de la portada (hero)

## Cómo se llaman

Van en esta misma carpeta como `hero-1`, `hero-2`… hasta `hero-8`.
Numéralas **seguidas, sin saltos** (1, 2, 3…): el carrusel corta en la primera
que falta. La extensión puede ser `.jpg`, `.jpeg`, `.png` o `.webp` — el landing prueba
esas cuatro en ese orden y se queda con la primera que exista, así que puedes
cambiar un PNG por un JPG sin tocar una línea de código.

No hace falta llenar las 8 ranuras. Con 3 ya se siente un carrusel; con 1 sola
la portada queda fija y se ve bien igual. Si no hay ninguna, el degradado azul
acero del CSS se sostiene solo y la página nunca se ve rota.

## Cómo se comportan

1. Entran de una en una, con un fundido de 2.2 s y un zoom lento.
2. Cada foto se queda 6.5 s.
3. Al terminar la vuelta se apagan todas y queda **solo el fondo azul acero**
   durante 10 s.
4. Después el carrusel vuelve a arrancar.

Con 5 fotos el ciclo completo dura unos 45 s. El respiro en azul es a propósito:
sin él la portada se siente un televisor y compite con el botón de registro.

No lleva flechas ni puntos tampoco a propósito — es ambiente, no algo para
navegar.

## Qué foto funciona

- **Horizontal**, mínimo 1600 px de ancho. Por debajo se ve pixelada en pantallas grandes.
- Peso: idealmente menos de 500 KB cada una. Son lo primero que carga la página.
- El velo oscuro cae con más fuerza sobre la **izquierda**, que es donde va el
  titular. Deja lo interesante de la foto hacia el **centro o la derecha**.
- Lo que mejor convierte son **tus propias fotos** de los inmuebles que ya
  colocaste. Una fachada real de Ate o SJL dice más que un penthouse de stock:
  la portada funciona como filtro y le avisa a la gente si este servicio es
  para ellos.

## Qué NO puedes usar

- Fotos con marca de agua (Shutterstock, Getty, Freepik premium). Aunque se vea
  tenue, es la prueba de que no tienes licencia.
- Fotos sacadas de Google Imágenes sin revisar la licencia.
- Capturas de portales de anuncios (Urbania, Adondevivir, Properati) — las fotos
  son del anunciante, no del portal.

Bancos gratuitos con licencia de uso comercial: Unsplash, Pexels, Pixabay.
