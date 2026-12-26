import { useState } from 'react';
import { 
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger 
} from '@/components/ui/dialog';
import { ScrollArea } from '@/components/ui/scroll-area';
import { HelpCircle, BookOpen, Image, Presentation, Images, Headphones, Orbit, Users, Shield, Keyboard, CloudDownload, Sparkles, Search } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useLicense } from '@/contexts/LicenseContext';

const allSections = [
  { id: 'overview', label: 'Overview', icon: <BookOpen className="h-4 w-4" />, adminOnly: false, roles: [] },
  { id: 'media', label: 'Library: files', icon: <Image className="h-4 w-4" />, adminOnly: false, roles: ['editor', 'uploader'] },
  { id: 'courses', label: 'Create: pages', icon: <BookOpen className="h-4 w-4" />, adminOnly: false, roles: ['editor'] },
  { id: 'space', label: 'Create: 3D Space', icon: <Orbit className="h-4 w-4" />, adminOnly: false, roles: ['editor', 'presenter'] },
  { id: 'presenter', label: 'Present', icon: <Presentation className="h-4 w-4" />, adminOnly: false, roles: ['editor', 'presenter'] },
  { id: 'gallery', label: 'Library: gallery', icon: <Images className="h-4 w-4" />, adminOnly: false, roles: ['editor', 'uploader', 'presenter'] },
  { id: 'podcast', label: 'Listen', icon: <Headphones className="h-4 w-4" />, adminOnly: false, roles: ['editor', 'podcast'] },
  { id: 'knowledge', label: 'Knowledge Base', icon: <Search className="h-4 w-4" />, adminOnly: false, roles: [] },
  { id: 'users', label: 'User Management', icon: <Users className="h-4 w-4" />, adminOnly: true, roles: [] },
  { id: 'roles', label: 'Roles & Permissions', icon: <Shield className="h-4 w-4" />, adminOnly: true, roles: [] },
  { id: 'ai-credits', label: 'AI Credits & Limits', icon: <Sparkles className="h-4 w-4" />, adminOnly: true, roles: [] },
  { id: 'architecture', label: 'System Architecture', icon: <CloudDownload className="h-4 w-4" />, adminOnly: true, roles: [] },
  { id: 'shortcuts', label: 'Keyboard Shortcuts', icon: <Keyboard className="h-4 w-4" />, adminOnly: false, roles: [] },
];

export function AppManual() {
  const [activeSection, setActiveSection] = useState('overview');
  const { isSuperAdmin, canEdit, canUpload, canPresent, canPodcast } = useLicense();

  const sections = allSections.filter(s => {
    if (s.adminOnly) return isSuperAdmin;
    if (s.roles.length === 0) return true;
    if (isSuperAdmin) return true;
    return s.roles.some(r => {
      if (r === 'editor') return canEdit;
      if (r === 'uploader') return canUpload;
      if (r === 'presenter') return canPresent;
      if (r === 'podcast') return canPodcast;
      return false;
    });
  });

  return (
    <Dialog>
      <DialogTrigger asChild>
        <button
          className="p-2 rounded-lg hover:bg-muted transition-colors text-muted-foreground hover:text-foreground"
          title="Application Manual"
        >
          <HelpCircle className="h-5 w-5" />
        </button>
      </DialogTrigger>
      <DialogContent className="max-w-4xl h-[80vh] p-0 gap-0">
        <DialogHeader className="p-4 pb-0">
          <DialogTitle className="flex items-center gap-2">
            <BookOpen className="h-5 w-5 text-primary" />
            Kartik Dholakia Application Manual
          </DialogTitle>
        </DialogHeader>
        <div className="flex flex-1 min-h-0 border-t border-border/50 mt-3">
          <nav className="w-48 border-r border-border/50 p-2 space-y-0.5">
            {sections.map(s => (
              <button
                key={s.id}
                onClick={() => setActiveSection(s.id)}
                className={cn(
                  'w-full flex items-center gap-2 px-3 py-2 rounded-lg text-sm transition-colors text-left',
                  activeSection === s.id
                    ? 'bg-primary/15 text-primary font-medium'
                    : 'text-muted-foreground hover:text-foreground hover:bg-muted/50'
                )}
              >
                {s.icon}
                {s.label}
              </button>
            ))}
          </nav>
          <ScrollArea className="flex-1 p-6">
            {activeSection === 'overview' && <OverviewSection sections={sections} />}
            {activeSection === 'media' && <MediaSection />}
            {activeSection === 'courses' && <CoursesSection />}
            {activeSection === 'space' && <SpaceSection />}
            {activeSection === 'presenter' && <PresenterSection />}
            {activeSection === 'gallery' && <GallerySection />}
            {activeSection === 'podcast' && <PodcastSection />}
            {activeSection === 'knowledge' && <KnowledgeSection />}
            {activeSection === 'users' && isSuperAdmin && <UsersSection />}
            {activeSection === 'roles' && isSuperAdmin && <RolesSection />}
            {activeSection === 'ai-credits' && isSuperAdmin && <AiCreditsSection />}
            {activeSection === 'architecture' && isSuperAdmin && <ArchitectureSection />}
            {activeSection === 'shortcuts' && <ShortcutsSection />}
          </ScrollArea>
        </div>
      </DialogContent>
    </Dialog>
  );
}

const H = ({ children }: { children: React.ReactNode }) => <h2 className="text-lg font-semibold mb-3 text-foreground">{children}</h2>;
const P = ({ children }: { children: React.ReactNode }) => <p className="text-sm text-muted-foreground mb-3 leading-relaxed">{children}</p>;
const Li = ({ children }: { children: React.ReactNode }) => <li className="text-sm text-muted-foreground mb-1.5 leading-relaxed">{children}</li>;
const Tip = ({ children }: { children: React.ReactNode }) => (
  <div className="mt-3 p-3 rounded-lg bg-primary/5 border border-primary/10">
    <p className="text-sm text-muted-foreground"><span className="font-medium text-foreground">Tip: </span>{children}</p>
  </div>
);
const Note = ({ children }: { children: React.ReactNode }) => (
  <div className="mt-3 p-3 rounded-lg bg-muted/50 border border-border/50">
    <p className="text-sm text-muted-foreground"><span className="font-medium text-foreground">Note: </span>{children}</p>
  </div>
);

interface SectionDef { id: string; label: string; icon: React.ReactNode }

function OverviewSection({ sections }: { sections: SectionDef[] }) {
  const visibleModules = sections.filter(s => s.id !== 'overview' && s.id !== 'shortcuts' && s.id !== 'users' && s.id !== 'roles' && s.id !== 'architecture');
  const descriptions: Record<string, string> = {
    media: 'Upload, organize, tag, and manage all media assets (images, videos, PDFs).',
    courses: 'Create and manage courses with pages, rich text content, and linked media.',
    space: 'Arrange courses, slides, models and media in one 3D space, and fly through it to present.',
    presenter: 'Present pages with their linked media in a full-screen slideshow mode.',
    gallery: 'Browse media in a gallery view with album slideshows.',
    podcast: 'Listen to and follow along with course page audio.',
  };

  return (
    <div>
      <H>Welcome to Kartik Dholakia</H>
      <P>Kartik Dholakia is a comprehensive media and course management platform. There are four sections at the top: Create, Library, Present and Listen. Create switches between Pages and 3D Space, Library between Files and Gallery.</P>
      <h3 className="text-sm font-semibold mt-4 mb-2 text-foreground">Your Modules</h3>
      <ul className="space-y-2 mb-4">
        {visibleModules.map(s => (
          <li key={s.id} className="flex items-start gap-3 pl-2">
            <span className="mt-0.5 text-primary">{s.icon}</span>
            <div><span className="text-sm font-medium text-foreground">{s.label}</span> — <span className="text-sm text-muted-foreground">{descriptions[s.id] || ''}</span></div>
          </li>
        ))}
      </ul>
      <P>Use the Undo/Redo toolbar to revert recent changes. The Activity Indicator shows sync status and online/offline state.</P>
    </div>
  );
}

function MediaSection() {
  return (
    <div>
      <H>Library</H>
      <P>Upload, organize, tag, and share images, videos, audio, PDFs, and documents. Files live in tenant-scoped storage and are de-duplicated by checksum on upload.</P>
      <h3 className="text-sm font-semibold mt-4 mb-2 text-foreground">You can:</h3>
      <ul className="list-disc pl-6 mb-3">
        <Li>Drag-and-drop or click upload — duplicates are detected automatically and skipped.</Li>
        <Li>Files you can add, up to 2 GB each: pictures (JPG, PNG, GIF, WebP, SVG, BMP, AVIF), videos (MP4 is best, also WebM, MOV, MKV), sound (MP3, WAV, M4A, AAC, OGG, FLAC), documents (PDF, Word .docx), 3D models up to 40 MB (GLB is best, also single-file glTF, STL, PLY; compressed GLB works) and 3D lessons up to 50 MB (HTML or ZIP). Anything else is refused with a note on what to save it as. For PowerPoint, export a PDF or pictures.</Li>
        <Li>Create nested folders and albums; reorder via drag-and-drop.</Li>
        <Li>Add tags (multiple), then filter by tag with flexible / partial / exact match modes.</Li>
        <Li>Bulk select to move, tag, download (as ZIP), or soft-delete.</Li>
        <Li>Restore from Archive or permanently delete (editor/super-admin only).</Li>
        <Li>Open any item in a side-by-side preview with EXIF data.</Li>
        <Li>Add a 3D lesson: upload the .zip or .html file of an interactive page, for example one made in Claude. It must carry everything it needs, because lessons cannot reach the internet. Attach it to a page like a picture, click inside to use it, and press D to hold it still and draw on it.</Li>
        <Li>Share a filtered Gallery view by copying the URL — search, tags, and tab are encoded in it.</Li>
      </ul>
      <Tip>Soft-delete keeps items recoverable from the Archive. Permanent delete also clears storage and cascades to album/page links.</Tip>
    </div>
  );
}

function CoursesSection() {
  return (
    <div>
      <H>Create: pages</H>
      <P>A course holds pages, in order. Pages carry rich text, presenter notes, podcast script, and linked media. A longer course can group its pages under topic headings.</P>
      <h3 className="text-sm font-semibold mt-4 mb-2 text-foreground">You can:</h3>
      <ul className="list-disc pl-6 mb-3">
        <Li>Create courses and pages; mark pages as draft or published.</Li>
        <Li>Open a course's menu and choose <strong>Add topic heading</strong> to group pages. A topic is the same thing as a planet in the 3D Space, so a change in one shows in the other.</Li>
        <Li>Drag a page onto another page or heading to move it. Drag a heading to move the topic with all its pages. The Present and Listen lists show the same headings; click one to fold it.</Li>
        <Li>A heading's menu adds a page to it, renames it, moves it or removes it. Removing a heading keeps its pages.</Li>
        <Li><strong>Tidy pages</strong> in a course's menu, or in its settings in the 3D Space, gives all its written pages one size of title and text and even picture boxes, and takes off fonts and colours that came along with pasted text. You see every page before and after, and leave out the ones you want to keep. No word is changed, and pages you laid out yourself stay as they are. <strong>Undo</strong> brings everything back; later, open the same window and choose <strong>Put back as before</strong>. For a single page, use <strong>Tidy</strong> in the editor's tools.</Li>
        <Li><strong>Point by point</strong> shows a page one press at a time, so the room does not read ahead. You write the page as always; on your presenter screen you see faintly what comes next.</Li>
        <Li><strong>Insert, Question with answer</strong>: write the question and the choices, and press a letter to mark the right one. The answer appears with your next press, or when you click a choice.</Li>
        <Li><strong>Insert, Before and after</strong>: choose two pictures. In front of the room the first press sweeps from one to the other; then drag the handle.</Li>
        <Li>Use the AI assistant to generate a full course outline or page content (counts against the user's monthly AI credits).</Li>
        <Li>Apply a Course Template to clone an existing structure.</Li>
        <Li>Account menu, <strong>Import Data</strong>: bring in courses from an inKD or Lovable export. Choose the course file (.json) and the ZIP with its media together. <strong>Export Data</strong> makes one file with a course and everything it uses.</Li>
        <Li>Link media sentence-by-sentence so the right asset shows up during presentation and podcast playback.</Li>
        <Li>Attach Knowledge Base entries (pages, media, links) for AI-grounded answers.</Li>
        <Li>Open <strong>History</strong> in the editor to restore any of the last 20 auto-snapshots, or save a manual snapshot.</Li>
      </ul>
      <Note>Editing requires the <strong>editor</strong> role. Snapshots are also saved before any AI generation and before a restore.</Note>
    </div>
  );
}

function SpaceSection() {
  return (
    <div>
      <H>3D Space</H>
      <P>Every course is a galaxy. Inside it are planets (its topics, shown as a globe or one of your 3D models), slides (its pages) and floating media. Each can sit anywhere, at any size and turned any way.</P>
      <Tip>New here? Press the graduation cap at the top left of the 3D Space. It adds a <strong>Guided tour</strong> to follow with <strong>Present</strong>, and a practice galaxy to try things in.</Tip>
      <h3 className="text-sm font-semibold mt-4 mb-2 text-foreground">Move around</h3>
      <ul className="list-disc pl-6 mb-3">
        <Li>Drag to turn the view, use the wheel to zoom towards the pointer, and right-drag to slide sideways.</Li>
        <Li>Arrow keys turn and tilt, <kbd>Q</kbd> and <kbd>E</kbd> roll, <kbd>L</kbd> levels the view, <kbd>F</kbd> fits, <kbd>O</kbd> shows every course.</Li>
        <Li>Press <kbd>/</kbd> to find a slide, course, model or picture and fly to it. Tags are searched too.</Li>
      </ul>
      <h3 className="text-sm font-semibold mt-4 mb-2 text-foreground">Build</h3>
      <ul className="list-disc pl-6 mb-3">
        <Li>Turn the view first, then press <strong>Slide</strong>: the new slide faces you exactly as you are looking.</Li>
        <Li>Write on the page itself: double-click an empty spot and type. The small bar gives titles, lists and colours.</Li>
        <Li>Drop a picture, film, sound, 3D model or lesson where it should appear on the page, from <strong>Media</strong> or straight from a folder on this computer. Drag it to move it, pull a corner to resize it.</Li>
        <Li>Press <strong>Play</strong> to see the page as your audience will. <kbd>Esc</kbd> brings you back to it.</Li>
        <Li>In <strong>Open</strong> mode, click a slide to fly to it and edit it. In <strong>Arrange</strong> mode, click anything to move, turn or resize it.</Li>
        <Li>Open <strong>Media</strong> and drag from your library: onto a planet to change its model, or into empty space to let it float.</Li>
        <Li><strong>Path</strong> sets the order of the presentation, and which stops are skipped.</Li>
      </ul>
      <h3 className="text-sm font-semibold mt-4 mb-2 text-foreground">Inside a planet</h3>
      <ul className="list-disc pl-6 mb-3">
        <Li>From afar a planet's pages are points of light around it. Click the planet, then click it again, and you go in: its pages hang round you like in a museum, under its own sky.</Li>
        <Li>The round map shows every page as a dot, where you are and which way you look. Click a dot to go there. The <strong>Map</strong> switch in the layers menu hides it.</Li>
        <Li>In <strong>Arrange</strong>, move a page wherever you like. <strong>Hang it with the others again</strong> puts it back on the wall. Select the planet to choose another arrangement around it.</Li>
        <Li>Pages without a planet float in open space, with the nearest planets in view.</Li>
      </ul>
      <h3 className="text-sm font-semibold mt-4 mb-2 text-foreground">Atmospheres and journeys</h3>
      <ul className="list-disc pl-6 mb-3">
        <Li>Select a planet and choose its <strong>Atmosphere</strong>: sunny, rain, snow, desert, ocean, Mars, Saturn and more. The planet looks the part from outside, and its weather surrounds you inside. Left on <strong>Automatic</strong>, each planet gets a different one.</Li>
        <Li>Select the course (the sparkle at the top left) to give all its planets one atmosphere, or a different one each.</Li>
        <Li><strong>How you arrive here</strong> sets the journey. <strong>Automatic</strong> glides to a neighbour, and opens a wormhole when you come from another course. Choose a wormhole or black hole yourself where a new subject begins, and use them sparingly.</Li>
        <Li><strong>See-through</strong> makes a planet glassy, so you can look inside it.</Li>
      </ul>
      <h3 className="text-sm font-semibold mt-4 mb-2 text-foreground">Wallpaper instead of stars</h3>
      <ul className="list-disc pl-6 mb-3">
        <Li>Select the course (the sparkle at the top left) and choose a <strong>Wallpaper</strong>: one of twelve ready-made cloths, or any picture of yours. The stars make way for it, and it moves behind your pages as you fly.</Li>
        <Li><strong>Smooth</strong> stretches the picture into a wide curved wall, <strong>Silk folds</strong> lays it in folds, <strong>Soft waves</strong> gives long, calm swells. <strong>Depth</strong> sets how strongly it is shaped and <strong>Darker</strong> how far it steps back.</Li>
        <Li>A planet can have a wallpaper of its own. The switch below it lets planets show their own sky once you are there.</Li>
        <Li>Large, calm pictures work best: at least 2500 pixels wide, without writing in them.</Li>
      </ul>
      <h3 className="text-sm font-semibold mt-4 mb-2 text-foreground">See-through pages</h3>
      <ul className="list-disc pl-6 mb-3">
        <Li>While presenting, press <kbd>G</kbd> to go from <strong>Solid</strong> to <strong>Milk</strong>, <strong>Glass</strong> and <strong>Clear</strong>, or open the layers button for a slider. <strong>Keep for this course</strong> saves your choice.</Li>
        <Li>Letters turn light or dark by themselves, so they can be read on whatever is behind them.</Li>
      </ul>
      <h3 className="text-sm font-semibold mt-4 mb-2 text-foreground">Present</h3>
      <ul className="list-disc pl-6 mb-3">
        <Li>Drag along the thin line at the bottom edge to run through the whole presentation. A sign names each stop; let go and you fly there.</Li>
        <Li>Any clicker works. <kbd>→</kbd>, <kbd>Space</kbd>, <kbd>Enter</kbd> and <kbd>PageDown</kbd> show the next thing: first the page's media that is not on the page already, one after another, then the next page, and after the last page the next course. <kbd>←</kbd> and <kbd>PageUp</kbd> go back. <kbd>↓</kbd> and <kbd>↑</kbd> go straight to the next or previous page. <kbd>O</kbd> goes back to the overview.</Li>
        <Li><kbd>P</kbd> opens your <strong>presenter screen</strong>: the page on screen, what comes next, your notes and the time. See <strong>Present</strong> in this manual.</Li>
        <Li>What you arrive at stays sharp while the space behind it goes out of focus. The lens button at the bottom left turns this on and off, and the weather button beside it does the same for atmospheres.</Li>
        <Li><kbd>V</kbd> switches between flying through the space and showing slides one after another.</Li>
        <Li><kbd>D</kbd> draw, <kbd>L</kbd> laser, <kbd>S</kbd> spotlight, <kbd>M</kbd> magnifier, <kbd>B</kbd> and <kbd>W</kbd> black or white screen. While you draw, models hold still.</Li>
      </ul>
      <Note>New slides are drafts. They show here and when you present from this page, but Present shows them only once they are published.</Note>
      <Tip>Deleted something by mistake? Pages, courses, albums, folders and tags disappear at once, and <strong>Undo</strong> brings them back for a few seconds.</Tip>
      <Tip>Deleting a planet or floating picture from the space never deletes the file from your library.</Tip>
    </div>
  );
}

function PresenterSection() {
  return (
    <div>
      <H>Present</H>
      <P>Press a course to fly through it in 3D, or pick one page on the left to start there. The card at the top continues where you left off.</P>
      <ul className="list-disc pl-6 mb-3">
        <Li>Any clicker, or <kbd>→</kbd> <kbd>Space</kbd> <kbd>Enter</kbd>: the next thing. <kbd>←</kbd> back; <kbd>↓</kbd> <kbd>↑</kbd> straight to the next or previous page; <kbd>F5</kbd> starts; <kbd>F</kbd> fullscreen; <kbd>B</kbd> or <kbd>.</kbd> black screen; <kbd>Esc</kbd> exits.</Li>
        <Li><strong>Presenter screen</strong> (<kbd>P</kbd>): with a projector connected as a second screen it opens by itself. The show fills the projector, and your laptop shows the current page, the next one, your notes and the time. If Windows shows the same picture on both, press Windows + P and choose <strong>Extend</strong>. <strong>Swap screens</strong> exchanges the two.</Li>
        <Li>Write <strong>Presenter notes</strong> under a page in Create, or on the presenter screen itself. The audience never sees them, and files you share do not contain them.</Li>
        <Li><kbd>D</kbd> draws on any page; the drawing can be saved to your library.</Li>
        <Li>The three dots on a course make a <strong>PDF handout</strong> (four pages a sheet with lines, your notes, or full pages), or save the course to show without inKD, in any browser, as flat slides.</Li>
        <Li>Before a course is shown, inKD tells you which pictures may show who a patient is. <strong>Cover</strong> hides faces and names; the picture stays as it was in your library until you save, and you can take the cover off again later.</Li>
        <Li><strong>Planned minutes</strong>, set on a page in Create, count down on your presenter screen and turn amber when you run over.</Li>
        <Li>Reads page status: only <strong>published</strong> pages show in audience mode.</Li>
      </ul>
      <Tip>Drawings are tagged so you can find them later.</Tip>
      <Note>The older flat formats (Regular slides, Cinematic and podcast pages) are put away. An administrator can bring them back under <strong>Admin</strong>, in the watermark and presenter settings. Nothing made for them was deleted.</Note>
    </div>
  );
}

function GallerySection() {
  return (
    <div>
      <H>Gallery</H>
      <P>Read-friendly browsing surface for everyone who needs to see media but not manage it.</P>
      <ul className="list-disc pl-6 mb-3">
        <Li>Grid view with tag and search filters; open an album to play its slideshow.</Li>
        <Li>All filter state is reflected in the URL — bookmarkable and shareable.</Li>
        <Li>Lightbox supports keyboard navigation and side-by-side compare.</Li>
      </ul>
    </div>
  );
}

function PodcastSection() {
  return (
    <div>
      <H>Listen</H>
      <P>Plays a page as an audio lesson, with media changing in sync with each sentence.</P>
      <ul className="list-disc pl-6 mb-3">
        <Li>You fly through your course while it is read aloud: the planet and its title first, then its pages.</Li>
        <Li><kbd>Space</kbd> pauses, <kbd>→</kbd> <kbd>←</kbd> next and previous page, <kbd>↓</kbd> <kbd>↑</kbd> next and previous sentence.</Li>
        <Li>Click a 3D model, picture or film while you listen. The voice goes on while you turn a model, waits for a film with sound, and does not leave the page until you are done.</Li>
        <Li>Link a sentence to something that floats in the space, and the view flies to it while that sentence is spoken.</Li>
        <Li>Pages without a script stay up long enough to be read, then the podcast goes on.</Li>
        <Li>Play, pause, voice, pitch and speed are in the bar at the bottom. It hides while you listen; move the mouse to bring it back.</Li>
        <Li>Drag along the line in that bar to run through the sentences, or press an arrow for the next one.</Li>
        <Li>Goes on to the next page at the end of the script. You can switch this off.</Li>
        <Li>Play analytics (completed / duration) are logged for super-admin reporting.</Li>
        <Li><strong>Your own voice:</strong> open a page under Create, choose Podcast, then Record. The words stand in large letters beside the page; pause between sentences and the pictures follow your pauses. Pages without a recording use the computer’s voice, and other languages always do.</Li>
      </ul>
    </div>
  );
}

function KnowledgeSection() {
  return (
    <div>
      <H>Knowledge Base (Ask KD)</H>
      <P>Ask a question in your own words. KD searches every page of your courses, with their scripts, and answers only from them.</P>
      <ul className="list-disc pl-6 mb-3">
        <Li>The pages under an answer are the ones it came from.</Li>
        <Li>When your pages do not cover something, it says so instead of guessing.</Li>
        <Li>Links, notes and media that an editor added to the knowledge base are searched as well.</Li>
        <Li>Shared readers only get answers from courses they may open.</Li>
      </ul>
      <Note>KD runs on this computer. Check a clinical figure on the page itself before you use it.</Note>
    </div>
  );
}

function UsersSection() {
  return (
    <div>
      <H>User Management (Super-Admin)</H>
      <P>Press the cog at the top right and choose <strong>Users</strong>. Each user belongs to one tenant and carries one or more roles.</P>
      <h3 className="text-sm font-semibold mt-4 mb-2 text-foreground">Create / invite:</h3>
      <ul className="list-disc pl-6 mb-3">
        <Li><strong>Invite by email</strong> (default) sends a magic-link; the user picks their own password.</Li>
        <Li><strong>Bulk invite</strong> accepts comma- or newline-separated email addresses in one shot.</Li>
        <Li>Or set a password manually for service / shared accounts.</Li>
      </ul>
      <h3 className="text-sm font-semibold mt-4 mb-2 text-foreground">Edit existing:</h3>
      <ul className="list-disc pl-6 mb-3">
        <Li>Change display name, tenant assignment, role set, AI credit limit, and super-admin flag.</Li>
        <Li>Select multiple rows for bulk role / tenant / delete actions.</Li>
        <Li>All changes are written to <code>audit_log</code> — viewable from the Admin Dashboard.</Li>
      </ul>
      <Note>The bootstrap super-admin (<code>inkd@kdx.8shield.net</code>) is created automatically on first sign-in and cannot be downgraded from the UI.</Note>
    </div>
  );
}

function RolesSection() {
  const cell = "py-2 px-3 align-top";
  const yes = <span className="text-emerald-400">✓</span>;
  const no = <span className="text-muted-foreground/50">—</span>;
  return (
    <div>
      <H>Roles & Permissions</H>
      <P>Roles are additive. A user with both <strong>editor</strong> and <strong>media</strong> gets the union of their capabilities. <strong>super_admin</strong> overrides everything.</P>
      <div className="overflow-x-auto">
        <table className="w-full text-xs border-collapse mb-4">
          <thead>
            <tr className="border-b border-border">
              <th className={cn(cell, "text-left text-foreground")}>Capability</th>
              <th className={cn(cell, "text-center text-foreground")}>super_admin</th>
              <th className={cn(cell, "text-center text-foreground")}>editor</th>
              <th className={cn(cell, "text-center text-foreground")}>media</th>
              <th className={cn(cell, "text-center text-foreground")}>uploader</th>
              <th className={cn(cell, "text-center text-foreground")}>presenter</th>
              <th className={cn(cell, "text-center text-foreground")}>podcast</th>
            </tr>
          </thead>
          <tbody className="text-muted-foreground">
            {[
              ['Create / edit courses & pages', yes, yes, no, no, no, no],
              ['Generate AI content (pages, courses, images)', yes, yes, no, no, no, no],
              ['Upload media', yes, yes, yes, yes, no, no],
              ['Manage media (tag, move, delete)', yes, yes, yes, no, no, no],
              ['Create / edit albums', yes, yes, yes, no, no, no],
              ['Present in Presenter mode', yes, yes, no, no, yes, no],
              ['Use Podcast playback', yes, yes, no, no, no, yes],
              ['Ask KD (Knowledge Base)', yes, yes, yes, yes, yes, yes],
              ['User Management & tenants', yes, no, no, no, no, no],
              ['View Admin Dashboard / audit log', yes, no, no, no, no, no],
              ['Cross-tenant visibility', yes, no, no, no, no, no],
            ].map((row, i) => (
              <tr key={i} className="border-b border-border/40">
                {row.map((c, j) => (
                  <td key={j} className={cn(cell, j === 0 ? 'text-left text-foreground' : 'text-center')}>{c}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <P>All read/write checks are enforced server-side via Postgres RLS (<code>can_see_tenant</code> / <code>can_write_tenant</code> / <code>has_role</code>). The UI hides what the user can't do, but the database is the source of truth.</P>
    </div>
  );
}

function AiCreditsSection() {
  return (
    <div>
      <H>AI Credits & Limits</H>
      <P>The platform charges <strong>one credit per successful AI request</strong> — not by token count or dollar value. This keeps allocation predictable for admins and users.</P>

      <h3 className="text-sm font-semibold mt-4 mb-2 text-foreground">What counts as one credit</h3>
      <ul className="list-disc pl-6 mb-3">
        <Li>Generating page content or a course outline.</Li>
        <Li>Suggesting page images.</Li>
        <Li>Each Ask KD (Knowledge Base) question.</Li>
      </ul>
      <P>Document parsing (PDF / DOCX) does <strong>not</strong> consume credits but has its own 10/min burst limit.</P>

      <h3 className="text-sm font-semibold mt-4 mb-2 text-foreground">How limits work</h3>
      <ul className="list-disc pl-6 mb-3">
        <Li><strong>Monthly cap (per user):</strong> set in User Management → <em>AI Credits Limit</em>. Leave the field blank or tick <em>Unlimited</em> to remove the cap.</Li>
        <Li>The counter is per calendar month (UTC, <code>YYYY-MM</code>) and resets automatically on the 1st.</Li>
        <Li><strong>Burst cap:</strong> 20 AI calls per minute per user — protects the gateway from runaway loops.</Li>
        <Li>Both caps are enforced server-side in <code>gateAiCredit</code> <em>before</em> the model is called, so users can't bypass them from the client.</Li>
      </ul>

      <h3 className="text-sm font-semibold mt-4 mb-2 text-foreground">How users see it</h3>
      <ul className="list-disc pl-6 mb-3">
        <Li>The AI meter in <strong>Settings</strong> shows used / limit and refreshes whenever a call completes (or is denied).</Li>
        <Li>Hitting the monthly cap surfaces a clear toast: <em>"Monthly AI credit limit reached. Contact your administrator."</em></Li>
        <Li>Hitting the burst cap surfaces: <em>"Slow down — too many AI requests this minute."</em></Li>
      </ul>

      <h3 className="text-sm font-semibold mt-4 mb-2 text-foreground">How to allocate</h3>
      <ul className="list-disc pl-6 mb-3">
        <Li><strong>Typical editor:</strong> 200–500/month.</Li>
        <Li><strong>Power user / instructional designer:</strong> 1000–2000/month.</Li>
        <Li><strong>Read-only / podcast / presenter:</strong> 50–100/month (they mostly only use Ask KD).</Li>
        <Li><strong>Service accounts:</strong> Unlimited, but watch the audit log.</Li>
      </ul>

      <Tip>Inspect per-user usage in the <strong>Admin Dashboard → AI usage</strong> panel. Raise a limit by editing the user; the change takes effect on the next request.</Tip>
      <Note>If you ever need to deny AI entirely for a user, set the limit to <strong>0</strong>. They keep all other access but every AI call returns 402.</Note>
    </div>
  );
}

function ArchitectureSection() {
  return (
    <div>
      <H>System Architecture (Super-Admin)</H>
      <P>This is the offline edition: the database, sign-in, media files and AI all run on this laptop, and nothing is sent to the internet.</P>
      <ul className="list-disc pl-6 mb-3">
        <Li><strong>Tenant isolation</strong> is enforced by the app's local server on every read and write, using the <code>admin_name</code> column and tenant memberships.</Li>
        <Li><strong>Media files</strong> are kept in the <code>files</code> folder inside the data folder shown in Settings, up to 2 GB each.</Li>
        <Li><strong>Offline AI</strong>: a Qwen3 language model runs on this laptop's graphics card or processor. Check its answers before teaching from them.</Li>
        <Li><strong>Documents</strong>: PDF and Word text is read locally. Scanned PDFs use the text recognition built into Windows.</Li>
        <Li><strong>Email</strong>: messages are prepared and saved in the outbox, but never sent.</Li>
        <Li><strong>Observability</strong>: <code>app_events</code> (telemetry), <code>client_errors</code> (uncaught render errors), <code>audit_log</code> (admin actions), <code>ai_usage</code> (per-user month counter), <code>rate_limit</code> (rolling 1-min windows). All surfaced in the Admin Dashboard.</Li>
        <Li><strong>Backups & undo</strong>: inKD saves a full copy every day by itself and keeps the last seven (File &gt; Automatic backup). Choose another drive there if you can: a copy on the same drive does not help when that drive fails. File &gt; Back up all data makes an extra copy anywhere, and File &gt; Restore from backup brings one back. 20-step in-memory undo/redo for editors; up to 20 page revisions per page auto-snapshotted at most once a minute.</Li>
      </ul>
    </div>
  );
}

function ShortcutsSection() {
  return (
    <div>
      <H>Keyboard Shortcuts</H>
      <table className="w-full text-sm border-collapse">
        <thead>
          <tr className="border-b border-border">
            <th className="text-left py-2 px-3 text-foreground">Action</th>
            <th className="text-left py-2 px-3 text-foreground">Shortcut</th>
          </tr>
        </thead>
        <tbody className="text-muted-foreground">
          <tr className="border-b border-border/50"><td className="py-2 px-3">Undo last action</td><td className="py-2 px-3 font-mono text-foreground">Ctrl + Z</td></tr>
          <tr className="border-b border-border/50"><td className="py-2 px-3">Redo</td><td className="py-2 px-3 font-mono text-foreground">Ctrl + Shift + Z</td></tr>
          <tr className="border-b border-border/50"><td className="py-2 px-3">Multi-select</td><td className="py-2 px-3 font-mono text-foreground">Ctrl + Click</td></tr>
          <tr className="border-b border-border/50"><td className="py-2 px-3">Range select</td><td className="py-2 px-3 font-mono text-foreground">Shift + Click</td></tr>
          <tr className="border-b border-border/50"><td className="py-2 px-3">Presenting: next, back</td><td className="py-2 px-3 font-mono text-foreground">→ Space Enter PageDown, ← PageUp</td></tr>
          <tr className="border-b border-border/50"><td className="py-2 px-3">Presenting: next or previous page</td><td className="py-2 px-3 font-mono text-foreground">↓ ↑</td></tr>
          <tr className="border-b border-border/50"><td className="py-2 px-3">Presenter screen with notes and time</td><td className="py-2 px-3 font-mono text-foreground">P</td></tr>
          <tr className="border-b border-border/50"><td className="py-2 px-3">Black screen</td><td className="py-2 px-3 font-mono text-foreground">B or .</td></tr>
          <tr className="border-b border-border/50"><td className="py-2 px-3">Start presenting</td><td className="py-2 px-3 font-mono text-foreground">F5</td></tr>
          <tr className="border-b border-border/50"><td className="py-2 px-3">Exit fullscreen</td><td className="py-2 px-3 font-mono text-foreground">Esc</td></tr>
          <tr className="border-b border-border/50"><td className="py-2 px-3">Confirm or Save</td><td className="py-2 px-3 font-mono text-foreground">Enter</td></tr>
          <tr className="border-b border-border/50"><td className="py-2 px-3">Reorder / link items</td><td className="py-2 px-3 font-mono text-foreground">Drag & Drop</td></tr>
        </tbody>
      </table>
    </div>
  );
}
