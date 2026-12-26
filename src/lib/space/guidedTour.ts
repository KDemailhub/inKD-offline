/**
 * The guided tour: a real course that explains universe, galaxy, planet and
 * slide by being one, followed by a small practice course. Everything in it can
 * be edited, moved or deleted like any other course.
 */
import { arrange, blankObject, coreId, slideId, type SpaceObject, type Vec3 } from './model';

/** Rows of the comparison table that were true before the editor showed topics, and what they say now. */
export const TOUR_CORRECTIONS = [
  ['Not shown', 'A topic heading'],
  ['Called a topic in the list', 'A page under its topic'],
] as const;

export const TOUR_TITLE = 'Guided tour';
export const PRACTICE_TITLE = 'Practice galaxy';

/** Files the tour brings along, by key. */
export const TOUR_FILES = {
  cover: { file: 'cover.jpg', name: 'Tour - galaxy' },
  universe: { file: 'universe.jpg', name: 'Tour - universe' },
  galaxy: { file: 'galaxy.jpg', name: 'Tour - course as a galaxy' },
  planet: { file: 'planet.jpg', name: 'Tour - topic as a planet' },
  slide: { file: 'slide.jpg', name: 'Tour - page as a slide' },
  lessonCover: { file: 'lesson-cover.jpg', name: 'Tour - lesson cover' },
  model: { file: 'ringed-planet.glb', name: 'Tour - ringed planet' },
  lesson: { file: 'planet-with-live-controls.zip', name: 'Tour - planet with live controls' },
} as const;
export type TourFile = keyof typeof TOUR_FILES;

type Url = (key: TourFile) => string;
export interface TourSlide { title: string; html: (url: Url) => string; media?: TourFile[] }
export interface TourPlanet { label: string; color: string; model?: TourFile; pos: Vec3; slides: TourSlide[] }

const item = (x: number, y: number, w: number, h: number, inner: string, z = 1, size = 1) =>
  `<div class="inkd-stage-item" style="left:${x}%;top:${y}%;width:${w}%;height:${h}%;z-index:${z}${size === 1 ? '' : `;font-size:${size}em`}">${inner}</div>`;
const pic = (src: string, alt: string) => `<img src="${src}" alt="${alt}" style="width:100%;height:100%;object-fit:contain;display:block" />`;
const stage = (...items: string[]) => `<div class="inkd-stage">${items.join('')}</div>`;
const list = (...lines: string[]) => `<ul>${lines.map((l) => `<li>${l}</li>`).join('')}</ul>`;
/** Heading and text on the left, a picture on the right. */
const beside = (title: string, body: string, picture: TourFile, alt: string) => (url: Url) =>
  stage(item(5, 7, 52, 17, `<h1>${title}</h1>`, 2, 0.95), item(5, 25, 50, 70, body, 1), item(59, 14, 37, 68, pic(url(picture), alt), 3));
const table = (rows: string[][]) => `<table style="width:100%;border-collapse:collapse;text-align:left">${rows.map((r, i) =>
  `<tr>${r.map((c) => (i ? `<td style="padding:0.5em 0.8em 0.5em 0;border-top:1px solid rgba(128,140,165,0.4);vertical-align:top">${c}</td>` : `<th style="padding:0 1em 0.5em 0;white-space:nowrap;font-weight:600;opacity:0.7">${c}</th>`)).join('')}</tr>`).join('')}</table>`;

export const TOUR: TourPlanet[] = [
  {
    label: 'The map', color: '#4263eb', pos: [-13.5, 9.5, 0],
    slides: [
      {
        title: 'Welcome to your universe', media: ['cover'],
        html: (url) => stage(
          item(-1, -1.8, 102, 103.6, pic(url('cover'), 'A spiral galaxy')),
          item(6, 12, 42, 34, '<h1><span style="color:#ffffff">This is your universe</span></h1>', 2, 1.3),
          item(6, 52, 34, 40, '<p><span style="color:#dbe7ff">Every course you make lives here.</span></p><p><span style="color:#dbe7ff">Press ↓ to fly to the next stop and ↑ to go back.</span></p>', 3),
        ),
      },
      {
        title: 'Four levels',
        html: (url) => stage(
          item(5, 7, 90, 15, '<h1>Four levels, each inside the last</h1>', 1),
          ...([['universe', 'Universe', 'All your courses'], ['galaxy', 'Galaxy', 'One course'], ['planet', 'Planet', 'One topic'], ['slide', 'Slide', 'One page']] as const).flatMap(([key, name, what], i) => [
            item(5 + i * 23, 27, 21, 37.4, pic(url(key), name), i + 2),
            item(5 + i * 23, 67, 22, 26, `<h2>${name}</h2><p>${what}</p>`, i + 6, 0.92),
          ]),
        ),
      },
      {
        title: 'The same course, two views',
        html: () => stage(
          item(5, 9, 90, 16, '<h1>The same course, two views</h1>'),
          item(5, 25, 90, 58, table([
            ['3D Space', 'Course Editor', 'What it holds'],
            ['<strong>Galaxy</strong>', 'A course', 'Everything on one subject'],
            ['<strong>Planet</strong>', 'A topic heading', 'Pages that belong together'],
            ['<strong>Slide</strong>', 'A page under its topic', 'One screen: text, pictures, films, 3D'],
          ]), 2),
          item(5, 85, 90, 11, '<p>Change a page in one view and it changes in the other.</p>', 3),
        ),
      },
    ],
  },
  {
    label: 'Finding your way', color: '#e8590c', pos: [13.5, 9.5, -4],
    slides: [
      { title: 'In and out', html: beside('In and out', list('Click a galaxy, a planet or a slide to fly to it.', 'Click empty space to go one level back out.', 'Press <strong>O</strong> to see the whole course.', 'The line at the bottom left says where you are. Click a name in it to go there.'), 'galaxy', 'A course with its planets and slides') },
      { title: 'Look around', html: beside('Look around', list('Drag to turn the view.', 'Use the wheel to move closer or further away.', 'Drag with the right button to slide sideways.', 'Lost? Press <strong>O</strong>.'), 'planet', 'A planet with its slides') },
      { title: 'Fly straight there', html: beside('Fly straight there', '<p>Press <strong>/</strong> and type a few letters of any slide, course, model or picture.</p><p>Press Enter and you fly to it, even in another galaxy.</p>', 'universe', 'Several galaxies') },
    ],
  },
  {
    label: 'Pictures, films and 3D', color: '#0ca678', model: 'model', pos: [-13.5, -9.5, -4],
    slides: [
      { title: 'Pictures come closer', media: ['planet', 'slide'], html: beside('Pictures come closer', '<p>Click the picture to enlarge it. Esc brings it back.</p><p>Press <strong>→</strong> to step through everything attached to this slide.</p><p>The planet beside this page is a 3D model.</p>', 'planet', 'A planet with its slides') },
      { title: '3D with live controls', media: ['lesson'], html: beside('3D with live controls', '<p>This slide carries a 3D lesson.</p><p>Press <strong>→</strong> to open it. Move its sliders, turn the planet, then press Esc.</p><p>What you make in Claude works the same way.</p>', 'lessonCover', 'A planet and its moon') },
      {
        title: 'Which file to ask Claude for',
        html: () => stage(
          item(5, 8, 90, 15, '<h1>Which file to ask Claude for</h1>'),
          item(5, 24, 90, 58, table([
            ['What you made', 'Ask for', 'In inKD'],
            ['3D with sliders, buttons or animation', '<strong>One offline HTML file</strong>', '3D lesson, controls still work'],
            ['A 3D object with colours', '<strong>GLB</strong>', '3D model you can turn'],
            ['An object for 3D printing', '<strong>STL</strong>', '3D model in one colour'],
          ]), 2, 0.95),
          item(5, 84, 90, 12, '<p>Say: “Make this one offline HTML file with every library inside it.”</p>', 3),
        ),
      },
    ],
  },
  {
    label: 'Presenting', color: '#ae3ec9', pos: [13.5, -9.5, 0],
    slides: [
      { title: 'Space or Slides', html: beside('Space or Slides', '<p>Press <strong>V</strong> to switch.</p>' + list('<strong>Space</strong> flies through the galaxy, so people see how topics relate.', '<strong>Slides</strong> fills the screen, one page after another.'), 'slide', 'A slide in front of a planet') },
      { title: 'One thing in focus', html: beside('One thing in focus', '<p>What you arrive at is sharp. Everything behind it goes soft, so people look where you want them to.</p><p>The round lens button at the bottom left turns this on and off.</p>', 'slide', 'A slide in front of a planet') },
      {
        title: 'Explain on the spot',
        html: () => stage(
          item(5, 9, 90, 16, '<h1>Explain on the spot</h1>'),
          item(5, 27, 43, 66, table([['Key', 'What it does'], ['<strong>D</strong>', 'Draw on anything'], ['<strong>L</strong>', 'Laser pointer'], ['<strong>S</strong>', 'Spotlight']]), 2),
          item(52, 27, 43, 66, table([['Key', 'What it does'], ['<strong>M</strong>', 'Magnifier'], ['<strong>B</strong>', 'Black screen'], ['<strong>F</strong>', 'Full screen']]), 3),
        ),
      },
      { title: 'Now make your own', html: beside('Now make your own', '<p>Press ↓ once more to fly on to the practice galaxy.</p><p>Then press Esc and open it in <strong>3D Space</strong>. Change anything you like: it is there to be tried out.</p>', 'universe', 'Several galaxies') },
    ],
  },
];

export const PRACTICE: TourSlide[] = [
  { title: 'Change these words', html: () => stage(item(8, 22, 84, 20, '<h1>Change these words</h1>', 1, 1.2), item(8, 48, 84, 36, '<p>In 3D Space, click this slide. It opens for editing beside the space. Click the text and type.</p>', 2, 1.2)) },
  { title: 'Drop a picture here', html: () => stage(item(8, 22, 84, 20, '<h1>Drop a picture here</h1>', 1, 1.2), item(8, 48, 84, 36, '<p>Press <strong>Media</strong> at the top right and drag a picture, a film or a 3D file onto this slide.</p>', 2, 1.2)) },
  { title: 'Add a topic of your own', html: () => stage(item(8, 22, 84, 20, '<h1>Add a topic of your own</h1>', 1, 1.2), item(8, 48, 84, 40, '<p>Press <strong>Planet</strong> to make a topic and give it a name.</p><p>Fly close to it and press <strong>Slide</strong>. The new page belongs to that planet and moves with it.</p>', 2, 1.2)) },
];

/** Planets and slides of the tour, placed. `topics` holds the slide ids in TOUR order. */
export function tourObjects(courseId: string, topics: string[], mediaId: (key: TourFile) => string | null): SpaceObject[] {
  const out: SpaceObject[] = [];
  let at = 0;
  TOUR.forEach((p, n) => {
    // The first planet takes the place of the one every course starts with.
    const id = n === 0 ? coreId(courseId) : crypto.randomUUID();
    const size = 5.6;
    const width = 5.4;
    out.push(blankObject('planet', courseId, { id, label: p.label, color: p.color, mediaId: p.model ? mediaId(p.model) : null, size, pos: p.pos, order: (at + n) * 10 }));
    arrange('halo', p.slides.length, width, size).forEach((spot, i) => {
      const topicId = topics[at + i];
      out.push(blankObject('slide', courseId, { id: slideId(topicId), topicId, label: p.slides[i].title, size: width, parentId: id, order: (at + n + 1 + i) * 10, ...spot }));
    });
    at += p.slides.length;
  });
  return out;
}
