import { SectionSkeleton } from '@/components/ui/section-skeleton';
import { useAppContext } from '@/contexts/AppContext';
import { useCourses, Topic } from '@/hooks/useCourses';
import { useCourseOutline } from '@/hooks/useCourseOutline';
import { useMediaWithActivity } from '@/hooks/useMediaWithActivity';
import { hasScript } from '@/lib/podcast/playbackMode';
import { scriptFromPage } from '@/lib/podcast/pageScript';
import { MediaItem } from '@/hooks/useMedia';
import { useLicense } from '@/contexts/LicenseContext';
import { getAuthFetchHeaders } from '@/lib/authFetch';
import { useToastContext } from '@/hooks/useToast.tsx';
import { useState, useRef, useCallback, useMemo, useEffect } from 'react';
import { getLicenseHeaders } from '@/lib/licenseToken';
import { Image, Sparkles, Link as LinkIcon, X, Loader2, Unlink, Wand2, Download, Check, Headphones, History, RotateCcw, LayoutGrid, Plus, ChevronDown, Palette, Move, AlignLeft, MonitorPlay, CircleHelp, SquareSplitHorizontal
} from 'lucide-react';
import { Switch } from '@/components/ui/switch';
import { SimpleRichTextEditor } from './editor/SimpleRichTextEditor';
import { LivePlaybackPreview, type PlaybackPreviewMode } from './editor/LivePlaybackPreview';
import { PageVoice } from './podcast/PageVoice';
import { voiceOf } from '@/lib/podcast/ownVoice';
import { TeachBar } from './editor/TeachBar';
import { useQuizWriting } from './editor/useQuizWriting';
import { freeSpot } from '@/lib/teach/freeSpot';
import { QUIZ, compareHtml } from '@/lib/teach/steps';
import { StagePlacementLayer, isStageHtml, parseStage, serializeStage, type StageItem } from './editor/StagePlacementLayer';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { SentenceMediaLinker } from './podcast/SentenceMediaLinker';
import { useOlderFormats } from '@/lib/olderFormats';
import { TopicLanguagesPanel } from './podcast/TopicLanguagesPanel';
import { useTranslationQueue } from '@/hooks/useTranslationQueue';
import { DraggableMediaGrid } from './topic/DraggableMediaGrid';
import { TextStylePresetList } from './editor/TextTemplates';
import { ContentTemplatesGallery } from './media/ContentTemplatesGallery';
import { useHistoryContext } from '@/contexts/HistoryContext';
import { SearchModeToggle } from '@/components/ui/search-mode-toggle';
import { matchesSearch, SearchMode } from '@/lib/searchUtils';
import { ensureKBResource } from '@/lib/knowledgeBase';
import { canonicalizeHtmlMedia } from '@/lib/mediaUrl';
import { useIsMobile } from '@/hooks/use-mobile';
import { useTopicRevisions } from '@/hooks/useTopicRevisions';
import { usePageChanged } from '@/lib/pageChanged';
import { tidyPage } from '@/lib/tidyPage';
import { tidyTools } from '@/components/TidyPagesDialog';
import { useTopicFrames } from '@/hooks/useTopicFrames';
import { useCourseCanvas } from '@/hooks/useCourseCanvas';
import { Sheet, SheetContent, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { textTemplateCss } from '@/lib/textTemplate';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { cn } from '@/lib/utils';
import { PageNotes } from '@/components/editor/PageNotes';
import { MediaThumb } from '@/components/presentation/SlideBody';
import { placedRatio, putOnPage, withStill, type PageSpot } from '@/lib/placedMedia';
import { useOffline } from '@/contexts/OfflineContext';
import { isWriteRejected } from '@/lib/db/write';
import { trackEvent } from '@/lib/telemetry';
import { PREVIEW_DEVICES, slideFormatWidth, resolveSlideFormat, SLIDE_FORMATS, type PreviewDevice } from '@/lib/authoringLayout';
import { Laptop, Tablet, Smartphone } from 'lucide-react';

interface LibraryMatch {
  id: string;
  display_name: string;
  url: string;
  matchScore: number;
}

interface ImageSuggestions {
  libraryMatches: LibraryMatch[];
  suggestions?: { keywords: string[]; description: string };
  generatedImage?: string | null;
}

/** A library item to put on the page, and where. */
export interface InsertRequest { key: number; item: MediaItem; at: PageSpot | null }

interface TopicEditorProps {
  /** Beside the 3D space, which already shows the slide: no preview pane. */
  compact?: boolean;
  insertRequest?: InsertRequest | null;
  /** The page itself on screen, when it can be worked on there. */
  pageHost?: HTMLElement | null;
  courseId: string;
  topicId: string;
}

export function TopicEditor({ courseId, topicId, compact = false, insertRequest = null, pageHost = null }: TopicEditorProps) {
  const older = useOlderFormats();
  const { courses, addTopic, updateTopic, duplicateTopic } = useCourses();
  const { outlines, shift, placeCopy } = useCourseOutline();
  const { setSelectedTopicId } = useAppContext();
  const { mediaItems, voices, patchMedia, linkMediaToTopic, unlinkMediaFromTopic, getMediaForTopic, uploadMedia, uploadMediaBlob, reorderTopicMedia, duplicateTopicMedia, saveModelPoster } = useMediaWithActivity();
  const { isLicenseValid, canEditContent: canEditTenantContent, readOnlyReason, adminName: licenseAdminName } = useLicense();
  const { online, offlineWriteEnabled } = useOffline();
  const { addToast } = useToastContext();
  const { recordTopicUpdate, recordMediaLink, recordMediaUnlink } = useHistoryContext();
  const [showMediaModal, setShowMediaModal] = useState(false);
  // The media modal serves two jobs: linking media to the topic, and picking
  // an existing library image to insert into the slide content.
  const [mediaModalMode, setMediaModalMode] = useState<'link' | 'insert'>('link');
  const [pickerTitle, setPickerTitle] = useState('');
  const insertPickerRef = useRef<((v: { url: string; alt?: string; id?: string } | null) => void) | null>(null);
  // Workspace tabs keep Content / Podcast / Media one screen high instead of a
  // long vertical scroll.
  const [editorTab, setEditorTab] = useState<'content' | 'podcast' | 'media'>(() => {
    const saved = localStorage.getItem('inkd.editor.tab');
    return saved === 'podcast' || saved === 'media' ? saved : 'content';
  });
  // Podcast tab has two panes so writing and sentence linking never share the
  // screen (the stacked layout forced constant scrolling on long scripts).
  const [podcastPane, setPodcastPane] = useState<'write' | 'link' | 'languages'>('write');
  const [podcastDrift, setPodcastDrift] = useState(0);
  // Playback monitor state. Device selection changes the preview, never the
  // authoring surface, so the editor remains stable and comfortable to use.
  const [previewDevice, setPreviewDevice] = useState<PreviewDevice>(() => {
    const saved = localStorage.getItem('inkd.editor.device');
    return saved === 'tablet' || saved === 'phone' ? saved : 'laptop';
  });
  const [previewMode, setPreviewMode] = useState<PlaybackPreviewMode>('presenter');
  const [previewVisible, setPreviewVisible] = useState(!compact);
  const [mobilePreviewOpen, setMobilePreviewOpen] = useState(false);
  const [showTemplatesGallery, setShowTemplatesGallery] = useState(false);
  const [showImageSuggestions, setShowImageSuggestions] = useState(false);
  const [imageSuggestions, setImageSuggestions] = useState<ImageSuggestions | null>(null);
  const [isGenerating, setIsGenerating] = useState(false);
  const [isSuggestingImages, setIsSuggestingImages] = useState(false);
  const [isGeneratingImage, setIsGeneratingImage] = useState(false);
  const [isSavingImage, setIsSavingImage] = useState(false);
  const saveTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const pendingContentRef = useRef<string | null>(null);
  // 'idle' means nothing has been written this session — it must never render
  // as "Saved". 'rejected' means the database refused the write.
  const [saveState, setSaveState] = useState<'idle' | 'unsaved' | 'saved' | 'rejected'>('idle');
  const [liveContent, setLiveContent] = useState<string | null>(null);
  const lastSavedContentRef = useRef<string>('');
  const podcastSaveTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const lastSavedPodcastRef = useRef<string>('');
  const isMobile = useIsMobile();
  const [showHistory, setShowHistory] = useState(false);
  const [pendingRestore, setPendingRestore] = useState<{ id: string; title: string } | null>(null);
  const lastSnapshotAtRef = useRef<number>(0);
  const { revisions, loading: revisionsLoading, snapshot, refresh: refreshRevisions } = useTopicRevisions(topicId);
  
  const course = courses.find(c => c.id === courseId);
  const topic = course?.topics?.find(t => t.id === topicId);
  // Content-scoped: editing is only enabled when this topic's owning tenant is
  // one the signed-in user could actually write (mirrors `can_write_tenant`).
  const topicOwner = (topic as any)?.admin_name ?? (course as any)?.admin_name ?? null;
  const canEditContent = isLicenseValid && canEditTenantContent(topicOwner) && (online || offlineWriteEnabled);
  const readOnlyNotice = isLicenseValid && topic ? readOnlyReason(topicOwner) : null;

  // Prepared translations refresh in the background AFTER the script is saved.
  // It can never block or alter a topic save; a failure is recorded and retryable.
  const { status: translationQueueStatus } = useTranslationQueue(
    topic?.id ?? null,
    (topic as any)?.podcast_script || topic?.content || '',
    !!topic?.podcast_mode && canEditContent,
  );

  // WYSIWYG background — mirror the topic's Canvas frame background inside
  // the editor so authors can see exactly which colors/fonts will read
  // against the background used in Cinematic and Podcast Canvas modes.
  const topicIds = useMemo(() => (course?.topics || []).map((t) => t.id), [course?.topics]);
  const { canvas: courseCanvas } = useCourseCanvas(courseId);
  const { frames, updateFrame, ensureFrames } = useTopicFrames(courseId, topicIds);
  const topicFrame = useMemo(() => frames.find((f) => f.topic_id === topicId), [frames, topicId]);
  const [optimisticBgColor, setOptimisticBgColor] = useState<string | null | undefined>(undefined);
  useEffect(() => {
    if (canEditContent) void ensureFrames();
  }, [canEditContent, ensureFrames]);
  useEffect(() => {
    setOptimisticBgColor(undefined);
  }, [topicId]);
  const effectiveBg = useMemo(() => {
    const url = topicFrame?.background_url;
    const color = optimisticBgColor !== undefined
      ? (optimisticBgColor || courseCanvas?.background_color || '#ffffff')
      : topicFrame?.background_color
      || courseCanvas?.background_color
      || '#ffffff';
    return { url: url ?? null, color };
  }, [optimisticBgColor, topicFrame?.background_url, topicFrame?.background_color, courseCanvas?.background_color]);
  const [bgOpen, setBgOpen] = useState(false);
  const setTopicBgColor = useCallback(async (color: string) => {
    setOptimisticBgColor(color);
    const target = topicFrame ?? (await ensureFrames()).find((frame) => frame.topic_id === topicId);
    if (!target) {
      setOptimisticBgColor(undefined);
      return;
    }
    try {
      await updateFrame(target.id, { background_color: color, background_url: null });
    } catch {
      setOptimisticBgColor(undefined);
    }
  }, [ensureFrames, topicFrame, topicId, updateFrame]);
  const clearTopicBg = useCallback(async () => {
    setOptimisticBgColor(null);
    const target = topicFrame ?? (await ensureFrames()).find((frame) => frame.topic_id === topicId);
    if (!target) {
      setOptimisticBgColor(undefined);
      return;
    }
    try {
      await updateFrame(target.id, { background_color: null, background_url: null });
    } catch {
      setOptimisticBgColor(undefined);
    }
  }, [ensureFrames, topicFrame, topicId, updateFrame]);

  // Persisted text style preset — same value drives every presentation surface.
  const textTemplateId = ((topic as any)?.text_template as string | null) ?? null;
  const templateStyles = useMemo(() => textTemplateCss(textTemplateId), [textTemplateId]);
  const setTopicTextTemplate = useCallback(async (id: string) => {
    await updateTopic(topicId, { text_template: id === 'default' ? null : id } as any);
    setBgOpen(false);
  }, [topicId, updateTopic]);

  if (topic && !lastSavedContentRef.current) {
    lastSavedContentRef.current = topic.content || '';
  }
  if (topic && !lastSavedPodcastRef.current) {
    lastSavedPodcastRef.current = (topic as any).podcast_script || '';
  }

  // Auto-snapshot at most once every 60s when content actually changed.
  const maybeSnapshot = useCallback(() => {
    if (!topic) return;
    const now = Date.now();
    if (now - lastSnapshotAtRef.current < 60_000) return;
    lastSnapshotAtRef.current = now;
    void snapshot({
      adminName: (topic as any).admin_name ?? licenseAdminName ?? null,
      title: topic.title,
      content: lastSavedContentRef.current,
      podcastScript: lastSavedPodcastRef.current,
    });
  }, [topic, licenseAdminName, snapshot]);

  const flushContentSave = useCallback((html: string) => {
    if (!canEditContent || !topic) return;
    if (html === lastSavedContentRef.current) {
      // Nothing changed. Do NOT claim "Saved" — that would assert a write that
      // never happened. Leave whatever state the last real write produced.
      setSaveState((s) => (s === 'unsaved' ? 'idle' : s));
      return;
    }
    const beforeTopic: Topic = { ...topic, content: lastSavedContentRef.current };
    const afterTopic: Topic = { ...topic, content: html };
    recordTopicUpdate(beforeTopic, afterTopic);

    const previousSaved = lastSavedContentRef.current;
    lastSavedContentRef.current = html;
    void Promise.resolve(updateTopic(topicId, { content: html }))
      .then(() => { setSaveState('saved'); trackEvent('topic_save', { topic_id: topicId }); })
      .catch((err) => {
        // The write did not land. Roll the "last saved" marker back so the next
        // attempt is not skipped as a no-op, and say so plainly.
        lastSavedContentRef.current = previousSaved;
        setSaveState(isWriteRejected(err) ? 'rejected' : 'unsaved');
        addToast(
          isWriteRejected(err)
            ? 'Not saved — the database refused this change'
            : 'Not saved — check your connection',
          'error',
        );
      });
    maybeSnapshot();
  }, [topicId, canEditContent, updateTopic, topic, recordTopicUpdate, maybeSnapshot, addToast]);

  const handleContentChange = useCallback((rawHtml: string) => {
    if (!canEditContent || !topic) return;

    // Never save a temporary viewing link into the text itself.
    const html = canonicalizeHtmlMedia(rawHtml);
    pendingContentRef.current = html;
    setLiveContent(html);
    setSaveState('unsaved');

    if (saveTimeoutRef.current) {
      clearTimeout(saveTimeoutRef.current);
    }

    saveTimeoutRef.current = setTimeout(() => {
      flushContentSave(html);
    }, 500);
  }, [canEditContent, topic, flushContentSave]);

  // Undo or tidying replaced the text: this editor's own copy is out of date.
  usePageChanged(topicId, (content) => {
    if (saveTimeoutRef.current) { clearTimeout(saveTimeoutRef.current); saveTimeoutRef.current = null; }
    pendingContentRef.current = null;
    lastSavedContentRef.current = content;
    setLiveContent(content);
    setSaveState('idle');
  });

  // Ctrl/Cmd+S — force an immediate save of any pending edit.
  const forceSave = useCallback(() => {
    if (saveTimeoutRef.current) {
      clearTimeout(saveTimeoutRef.current);
      saveTimeoutRef.current = null;
    }
    if (pendingContentRef.current !== null) {
      flushContentSave(pendingContentRef.current);
    }
    // No pending edit: nothing to save, so nothing to claim.
  }, [flushContentSave]);

  /** Upload a pasted/dropped image or GIF into the media library, return its URL.
   *  Offline, small images are inlined as data URLs so the layout can still be
   *  authored; the HTML syncs with the rest of the queued topic edit. */
  const handleUploadImage = useCallback(async (file: File): Promise<string | null> => {
    const offline = typeof navigator !== 'undefined' && !navigator.onLine;
    if (offline) {
      if (file.size > 1.5 * 1024 * 1024) {
        addToast('Offline: image too large (max 1.5 MB until back online)', 'error');
        return null;
      }
      const dataUrl = await new Promise<string | null>((resolve) => {
        const reader = new FileReader();
        reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : null);
        reader.onerror = () => resolve(null);
        reader.readAsDataURL(file);
      });
      if (dataUrl) addToast('Offline — image embedded in the slide and will sync with your edits', 'info');
      else addToast('Could not read that file', 'error');
      return dataUrl;
    }
    try {
      const result = await uploadMedia(file);
      if ((result as any)?.ok) {
        const item = (result as any).data as MediaItem;
        addToast('Image added to library and inserted', 'success');
        return item.url;
      }
      addToast((result as any)?.error?.message || 'Upload failed', 'error');
      return null;
    } catch (err) {
      addToast(err instanceof Error ? err.message : 'Upload failed', 'error');
      return null;
    }
  }, [addToast, uploadMedia]);


  // Free placement (Prezi-style) mode is inferred from the stored content, so
  // existing flowing-text topics keep behaving exactly as before.
  const currentContent = liveContent ?? topic?.content ?? '';
  const freePlacement = isStageHtml(currentContent);

  // ---- Slide format + device preview geometry -----------------------------
  // The course's slide format sets the authoring column width. The device
  // toggle only limits how much room that column is given on screen; content
  // is scaled to fit, never cropped, exactly like the presentation surfaces.
  const slideFormat = resolveSlideFormat((course as any)?.slide_format);
  const slideWidth = slideFormatWidth(slideFormat);
  const formatLabel = SLIDE_FORMATS.find((f) => f.id === slideFormat)?.label ?? 'Comfortable';

  const toggleFreePlacement = useCallback(() => {
    if (!canEditContent) return;
    if (freePlacement) {
      // Back to flowing text: concatenate the text blocks, keep images inline.
      const items = parseStage(currentContent);
      const html = items
        .sort((a, b) => a.y - b.y || a.x - b.x)
        .map((i) => (i.type === 'image'
          ? `<p><img${i.cls ? ` class="${i.cls}"` : ''} src="${i.html}" alt="${i.alt || ''}" width="480" /></p>`
          : i.html))
        .join('');
      handleContentChange(html || '<p></p>');
    } else {
      handleContentChange(serializeStage(parseStage(currentContent)));
    }
  }, [canEditContent, currentContent, freePlacement, handleContentChange]);



  /** This page alone, in the layout "Tidy pages" gives a whole course. */
  const tidyThis = useCallback(async () => {
    if (!canEditContent || !topic) return;
    const was = currentContent;
    const tools = tidyTools();
    try {
      await document.fonts?.ready;
      const r = await tidyPage(topic.title, was, { ...tools, attached: getMediaForTopic(topicId), library: mediaItems });
      if (!r.html) { addToast(r.kept === 'empty' ? 'There is nothing on this page yet' : r.kept === 'long' ? 'This page has too much on it for one screen. Split it in two first.' : 'This page is built in a way that could not be tidied safely', 'info'); return; }
      // Typed on in the meantime? Then that counts.
      if (pendingContentRef.current !== null && pendingContentRef.current !== was) return;
      handleContentChange(r.html);
      addToast('Page tidied', 'success', { actionLabel: 'Undo', durationMs: 9000, onAction: () => handleContentChange(was) });
    } finally { tools.end(); }
  }, [canEditContent, topic, topicId, currentContent, getMediaForTopic, mediaItems, handleContentChange, addToast]);

  const handlePodcastScriptChange = useCallback((html: string) => {
    if (!canEditContent || !topic) return;
    
    if (podcastSaveTimeoutRef.current) {
      clearTimeout(podcastSaveTimeoutRef.current);
    }
    
    podcastSaveTimeoutRef.current = setTimeout(() => {
      if (html === lastSavedPodcastRef.current) return;
      lastSavedPodcastRef.current = html;
      updateTopic(topicId, { podcast_script: html } as any);
      maybeSnapshot();
    }, 500);
  }, [topicId, canEditContent, updateTopic, topic, maybeSnapshot]);

  const handleRestoreRevision = useCallback(async (rev: { id: string; title: string | null; content: string | null; podcast_script: string | null }) => {
    if (!topic) return;
    // Snapshot the current state before restoring so the user can undo.
    lastSnapshotAtRef.current = 0;
    maybeSnapshot();
    const beforeTopic: Topic = { ...topic, content: lastSavedContentRef.current };
    const newContent = rev.content ?? '';
    const afterTopic: Topic = { ...topic, content: newContent };
    recordTopicUpdate(beforeTopic, afterTopic);
    lastSavedContentRef.current = newContent;
    lastSavedPodcastRef.current = rev.podcast_script ?? '';
    await updateTopic(topicId, {
      title: rev.title ?? topic.title,
      content: newContent,
      podcast_script: rev.podcast_script ?? undefined,
    } as any);
    addToast('Revision restored', 'success');
    setShowHistory(false);
    void refreshRevisions();
  }, [topic, topicId, updateTopic, recordTopicUpdate, addToast, maybeSnapshot, refreshRevisions]);
  // Reset per-topic save tracking whenever a different topic is opened.
  useEffect(() => {
    if (saveTimeoutRef.current) {
      clearTimeout(saveTimeoutRef.current);
      saveTimeoutRef.current = null;
    }
    pendingContentRef.current = null;
    setLiveContent(null);
    setSaveState('idle');
  }, [topicId]);

  const siblingTopics = useMemo(
    () => [...(course?.topics || [])].sort((a, b) => a.sort_order - b.sort_order),
    [course?.topics]
  );
  const topicIndex = siblingTopics.findIndex((t) => t.id === topicId);
  const heading = outlines.get(courseId)?.find((g) => g.planet && g.topicIds.includes(topicId))?.label;

  const goToSibling = useCallback((delta: number) => {
    const next = siblingTopics[topicIndex + delta];
    if (next) setSelectedTopicId(next.id);
  }, [siblingTopics, topicIndex, setSelectedTopicId]);

  const moveCurrentTopic = useCallback(async (delta: number) => {
    if (!canEditContent || topicIndex < 0 || !course) return;
    try {
      if (await shift(course, topicId, delta < 0 ? -1 : 1)) addToast(`Moved page ${delta < 0 ? 'up' : 'down'}`, 'success');
    } catch {
      addToast('Failed to reorder page', 'error');
    }
  }, [canEditContent, topicIndex, course, shift, topicId, addToast]);

  const duplicateCurrentTopic = useCallback(async () => {
    if (!canEditContent) return;
    try {
      const created = await duplicateTopic(topicId, duplicateTopicMedia);
      if (created) {
        if (course) await placeCopy({ ...course, topics: [...(course.topics ?? []), created] }, created.id, topicId);
        setSelectedTopicId(created.id);
        addToast('Page duplicated', 'success');
      }
    } catch {
      addToast('Failed to duplicate page', 'error');
    }
  }, [canEditContent, course, placeCopy, duplicateTopic, topicId, duplicateTopicMedia, setSelectedTopicId, addToast]);

  // Editor-scoped shortcuts. Bound to the editor pane (not window) so
  // Presenter / Podcast / drawing hotkeys are never affected.
  const handleEditorKeyDown = useCallback((e: React.KeyboardEvent<HTMLDivElement>) => {
    const mod = e.ctrlKey || e.metaKey;
    if (mod && !e.shiftKey && (e.key === 's' || e.key === 'S')) {
      e.preventDefault();
      // The save chip reports the real outcome once the database answers; do
      // not toast success here for a write that has not happened yet.
      forceSave();
    } else if (mod && e.key === 'Enter') {
      e.preventDefault();
      forceSave();
      goToSibling(1);
    } else if (mod && !e.shiftKey && (e.key === 'd' || e.key === 'D')) {
      e.preventDefault();
      void duplicateCurrentTopic();
    } else if (e.altKey && e.key === 'ArrowUp') {
      e.preventDefault();
      void moveCurrentTopic(-1);
    } else if (e.altKey && e.key === 'ArrowDown') {
      e.preventDefault();
      void moveCurrentTopic(1);
    }
  }, [forceSave, addToast, goToSibling, duplicateCurrentTopic, moveCurrentTopic]);

  const contentStats = useMemo(() => {
    const html = liveContent ?? topic?.content ?? '';
    const text = html.replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();
    const words = text ? text.split(' ').length : 0;
    return { words, minutes: Math.max(1, Math.round(words / 150)) };
  }, [liveContent, topic?.content]);



  const attachedMedia = getMediaForTopic(topicId);

  /** Open the library picker and resolve with the chosen image. */
  const pickImageFromLibrary = useCallback((title?: unknown): Promise<{ url: string; alt?: string; id?: string } | null> => {
    insertPickerRef.current?.(null);
    setPickerTitle(typeof title === 'string' ? title : '');
    setMediaModalMode('insert');
    setShowMediaModal(true);
    return new Promise((resolve) => { insertPickerRef.current = resolve; });
  }, []);

  /** Something ready-made at the end of the page. */
  const appendBlock = useCallback(async (raw: string, height: number, least: number, pageName: string): Promise<{ id: string; title: string } | null> => {
    const block = canonicalizeHtmlMedia(raw);
    const here = { id: topicId, title: topic?.title ?? '' };
    const now = pendingContentRef.current ?? topic?.content ?? '';
    if (!isStageHtml(now)) { handleContentChange(`${now}${block}<p><br></p>`); return here; }
    const items = parseStage(now);
    const spot = freeSpot(items, height, least);
    const item = (at: { x: number; y: number; w: number; h: number }, z: number, fs = at.w < 60 ? 0.9 : 1.1): StageItem => ({ id: `t${Date.now()}`, type: 'text', html: fs === 1.6 ? block.replace('class="inkd-quiz"', 'class="inkd-quiz inkd-tall"') : block, ...at, fs, z });
    if (spot) { handleContentChange(serializeStage([...items, item(spot, items.reduce((z, i) => Math.max(z, i.z), 0) + 1)])); return here; }
    // No room left here: it gets a page of its own, right after this one.
    try {
      const made = await addTopic(courseId, pageName);
      await updateTopic(made.id, { content: serializeStage([item({ x: 8, y: Math.max(8, (100 - height * 1.3) / 2), w: 84, h: Math.min(84, height * 1.3) }, 1, 1.6)]), status: topic!.status } as any);
      if (course) await placeCopy({ ...course, topics: [...(course.topics ?? []).filter((t) => t.id !== made.id), made] }, made.id, topicId);
      setSelectedTopicId(made.id);
      addToast('This page is full, so it has a page of its own right after it', 'success');
      return { id: made.id, title: pageName };
    } catch (err) { addToast(err instanceof Error ? err.message : 'The page could not be added', 'error'); return null; }
  }, [topic, handleContentChange, addTopic, updateTopic, course, placeCopy, courseId, topicId, setSelectedTopicId, addToast]);
  const insertQuiz = useCallback(() => {
    void appendBlock(QUIZ, 52, 32, 'What would you do?');
    addToast('Write your question. Press a letter to mark the right answer; it stays hidden until your next press on stage.', 'info', { durationMs: 9000 });
  }, [appendBlock, addToast]);
  const insertCompare = useCallback(async () => {
    const before = await pickImageFromLibrary('Choose the picture before');
    if (!before) return;
    const after = await pickImageFromLibrary('Now the picture after');
    if (!after) return;
    // The pictures belong to the page they ended up on.
    const page = await appendBlock(compareHtml(before, after), 62, 40, 'Before and after');
    if (!page) return;
    for (const id of new Set([before.id, after.id])) if (id) await linkMediaToTopic(id, page.id, page.title, course?.title ?? '').catch(() => {});
  }, [appendBlock, pickImageFromLibrary, linkMediaToTopic, course?.title]);
  useQuizWriting(canEditContent);

  /** Put a library item on the page; films, sound and 3D work from there. */
  const insertItem = useCallback(async (picked: MediaItem, at: PageSpot | null) => {
    if (!canEditContent || !topic) return;
    const item = await withStill(picked, saveModelPoster);
    const ratio = await placedRatio(item);
    handleContentChange(putOnPage(pendingContentRef.current ?? topic.content ?? '', topic.title, item, ratio, at));
    if (!getMediaForTopic(topicId).some((m) => m.id === item.id)) {
      try { await linkMediaToTopic(item.id, topicId, topic.title, course?.title); } catch { /* it is on the page already */ }
    }
  }, [canEditContent, topic, handleContentChange, getMediaForTopic, topicId, linkMediaToTopic, course?.title, saveModelPoster]);
  const insertItemRef = useRef(insertItem);
  insertItemRef.current = insertItem;

  /** Dropped on the page: from the library drawer, or files of any kind from this computer. */
  const dropHere = useCallback((data: DataTransfer, at: PageSpot): boolean => {
    const known = mediaItems.find((m: MediaItem) => m.id === data.getData('application/x-inkd-media'));
    if (known) { void insertItemRef.current(known, at); return true; }
    const files = Array.from(data.files ?? []);
    if (!files.length) return false;
    void (async () => {
      for (const file of files) {
        try {
          const r = await uploadMedia(file);
          if ((r as any)?.ok) await insertItemRef.current((r as any).data as MediaItem, at);
          else addToast(`“${file.name}” was not added. ${(r as any)?.error?.message ?? ''}`, 'error');
        } catch (err) { addToast(err instanceof Error ? err.message : `“${file.name}” could not be added`, 'error'); }
      }
    })();
    return true;
  }, [mediaItems, uploadMedia, addToast]);

  // Something picked or dropped outside this editor.
  const insertedRef = useRef(insertRequest?.key ?? 0);
  useEffect(() => {
    if (!insertRequest || insertedRef.current === insertRequest.key) return;
    insertedRef.current = insertRequest.key;
    void insertItemRef.current(insertRequest.item, insertRequest.at);
  }, [insertRequest]);

  const closeMediaModal = useCallback(() => {
    insertPickerRef.current?.(null);
    insertPickerRef.current = null;
    setShowMediaModal(false);
  }, []);

  // Must stay below every hook: the open topic can vanish (import, delete).
  if (!topic || !course) return null;

  const insertMediaPlaceholder = () => {
    if (!canEditContent) {
      addToast('You need editor permissions to link media', 'error');
      return;
    }
    setMediaModalMode('link');
    setShowMediaModal(true);
  };

  const handleMediaSelect = async (selectedMedia: MediaItem[]) => {
    if (mediaModalMode === 'insert') {
      const picked = selectedMedia[0];
      setShowMediaModal(false);
      const resolve = insertPickerRef.current;
      insertPickerRef.current = null;
      resolve?.(picked ? { url: picked.url, alt: picked.display_name, id: picked.id } : null);
      // Keep the topic's media list in sync so podcast + offline export ship it.
      if (picked && !pickerTitle && !attachedMedia.some((a) => a.id === picked.id)) {
        try {
          await linkMediaToTopic(picked.id, topicId, topic.title, course.title);
          ensureKBResource(courseId, 'media', picked.id);
        } catch { /* insertion still worked — the URL is public */ }
      }
      return;
    }
    let successCount = 0;
    for (const media of selectedMedia) {
      try {
        await linkMediaToTopic(media.id, topicId, topic.title, course.title);
        recordMediaLink(media.id, media.display_name, topicId);
        ensureKBResource(courseId, 'media', media.id);
        successCount++;
      } catch (err) {
        console.error(`Failed to link ${media.display_name}`, err);
      }
    }
    if (successCount > 0) {
      addToast(`${successCount} media linked successfully`, 'success');
    }
    if (successCount < selectedMedia.length) {
      addToast(`${selectedMedia.length - successCount} media failed to link`, 'error');
    }
    setShowMediaModal(false);
  };

  const handleUnlinkMedia = async (mediaId: string) => {
    const media = mediaItems.find(m => m.id === mediaId);
    try {
      await unlinkMediaFromTopic(mediaId, topicId);
      recordMediaUnlink(mediaId, media?.display_name || 'Media', topicId);
      addToast('Media unlinked', 'success');
    } catch (err) {
      addToast('Failed to unlink media', 'error');
    }
  };

  const handleGenerateContent = async () => {
    if (!canEditContent) {
      addToast('You need editor permissions to generate content', 'error');
      return;
    }

    setIsGenerating(true);
    try {
      const authHeaders = await getAuthFetchHeaders();
      const response = await fetch('/api/functions/generate-topic-content', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...authHeaders,
          ...getLicenseHeaders(),
        },
        body: JSON.stringify({
          topicTitle: topic.title,
          courseTitle: course.title,
          existingContent: topic.content || ''
        })
      });

      const data = await response.json();
      
      if (!response.ok) {
        if (response.status === 429) {
          addToast('Rate limit exceeded. Please wait a moment and try again.', 'error');
          return;
        }
        if (response.status === 402) {
          addToast('AI credits exhausted. Please add credits to continue.', 'error');
          return;
        }
        throw new Error(data.error || 'API request failed');
      }
      
      const generatedContent = data.content;

      const beforeTopic: Topic = { ...topic, content: lastSavedContentRef.current };
      const afterTopic: Topic = { ...topic, content: generatedContent };
      recordTopicUpdate(beforeTopic, afterTopic);
      lastSavedContentRef.current = generatedContent;
      
      await updateTopic(topicId, { content: generatedContent });
      addToast('Content generated successfully', 'success');
    } catch (err) {
      console.error('Generate content error:', err);
      addToast(err instanceof Error ? err.message : 'Failed to generate content', 'error');
    } finally {
      setIsGenerating(false);
    }
  };

  const handleSuggestImages = async () => {
    if (!canEditContent) {
      addToast('You need editor permissions to suggest images', 'error');
      return;
    }

    setIsSuggestingImages(true);
    setShowImageSuggestions(true);
    setImageSuggestions(null);

    try {
      const authHeaders = await getAuthFetchHeaders();
      const response = await fetch('/api/functions/suggest-topic-images', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...authHeaders,
          ...getLicenseHeaders(),
        },
        body: JSON.stringify({
          topicTitle: topic.title,
          courseTitle: course.title,
          mode: 'suggest',
          adminName: licenseAdminName || undefined
        })
      });

      const data = await response.json();
      
      if (!response.ok && response.status !== 429 && response.status !== 402) {
        throw new Error(data.error || 'Failed to suggest images');
      }
      
      setImageSuggestions(data);
    } catch (err) {
      console.error('Suggest images error:', err);
      addToast(err instanceof Error ? err.message : 'Failed to suggest images', 'error');
      setShowImageSuggestions(false);
    } finally {
      setIsSuggestingImages(false);
    }
  };

  const handleGenerateImage = async () => {
    setIsGeneratingImage(true);
    try {
      const authHeaders = await getAuthFetchHeaders();
      const response = await fetch('/api/functions/suggest-topic-images', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...authHeaders,
          ...getLicenseHeaders(),
        },
        body: JSON.stringify({
          topicTitle: topic.title,
          courseTitle: course.title,
          mode: 'generate',
          adminName: licenseAdminName || undefined
        })
      });

      const data = await response.json();
      
      if (!response.ok) {
        if (response.status === 429) {
          addToast('Rate limit exceeded. Please wait and try again.', 'error');
          return;
        }
        if (response.status === 402) {
          addToast('AI credits exhausted. Please add credits.', 'error');
          return;
        }
        throw new Error(data.error || 'Failed to generate image');
      }
      
      if (data.generatedImage) {
        setImageSuggestions(prev => prev ? { ...prev, generatedImage: data.generatedImage } : data);
        addToast('Image generated successfully!', 'success');
      } else {
        addToast('No image was generated', 'error');
      }
    } catch (err) {
      console.error('Generate image error:', err);
      addToast(err instanceof Error ? err.message : 'Failed to generate image', 'error');
    } finally {
      setIsGeneratingImage(false);
    }
  };

  const handleSaveGeneratedImage = async () => {
    if (!imageSuggestions?.generatedImage) return;
    
    setIsSavingImage(true);
    try {
      const base64Data = imageSuggestions.generatedImage.split(',')[1];
      const byteCharacters = atob(base64Data);
      const byteNumbers = new Array(byteCharacters.length);
      for (let i = 0; i < byteCharacters.length; i++) {
        byteNumbers[i] = byteCharacters.charCodeAt(i);
      }
      const byteArray = new Uint8Array(byteNumbers);
      const blob = new Blob([byteArray], { type: 'image/png' });

      const filename = `ai-${topic.title.replace(/[^a-z0-9]/gi, '-').toLowerCase()}-${Date.now()}`;
      const result = await uploadMediaBlob(blob, filename, topicId);
      
      if (result.ok) {
        addToast('Image saved to library and linked to page!', 'success');
        setShowImageSuggestions(false);
        setImageSuggestions(null);
      } else {
        throw new Error((result as { ok: false; error: { message: string } }).error.message);
      }
    } catch (err) {
      console.error('Save image error:', err);
      addToast(err instanceof Error ? err.message : 'Failed to save image', 'error');
    } finally {
      setIsSavingImage(false);
    }
  };

  const handleLinkSuggestedMedia = async (mediaId: string, displayName: string) => {
    try {
      await linkMediaToTopic(mediaId, topicId, topic.title);
      recordMediaLink(mediaId, displayName, topicId);
      addToast(`Linked "${displayName}" to page`, 'success');
    } catch (err) {
      addToast('Failed to link media', 'error');
    }
  };

  return (
    <div
      data-keep-place={`topic-${topicId}`}
      className="flex-1 p-3 sm:p-6 overflow-y-auto scrollbar-thin"
      onKeyDown={handleEditorKeyDown}
    >
      <div className={cn("mx-auto w-full")} style={{ maxWidth: isMobile ? undefined : 1480 }}>
        <div className={cn(compact ? "mb-2" : "mb-4 sm:mb-6", isMobile ? "flex flex-col gap-3" : "flex items-start justify-between")}>
          <div className="min-w-0">
            <div className="flex items-center gap-2 mb-1 sm:mb-2 flex-wrap">
              {!compact && <h2 className={cn("font-bold", isMobile ? "text-xl" : "text-2xl")}>{topic.title}</h2>}
              {(topic as any).status === 'draft' && (
                <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-medium bg-muted text-muted-foreground border border-border/50">Draft</span>
              )}
              {readOnlyNotice && (
                <span
                  className="inline-flex items-center px-2 py-0.5 rounded text-[11px] font-medium bg-muted text-muted-foreground border border-border/50"
                  title={readOnlyNotice}
                  data-testid="read-only-reason"
                >
                  {readOnlyNotice}
                </span>
              )}
              {canEditContent && saveState !== 'idle' && (
                <span
                  className={cn(
                    'inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-medium border',
                    saveState === 'rejected'
                      ? 'bg-destructive/10 text-destructive border-destructive/30'
                      : saveState === 'unsaved'
                      ? 'bg-amber-500/10 text-amber-500 border-amber-500/30'
                      : 'bg-muted/60 text-muted-foreground border-border/50'
                  )}
                  title={
                    saveState === 'rejected'
                      ? 'The database changed no rows — you may not have permission to change this page, or it may no longer exist'
                      : saveState === 'unsaved'
                      ? (typeof navigator !== 'undefined' && !navigator.onLine
                          ? 'Offline — changes queue and sync when back online'
                          : 'Saving shortly — press Ctrl/Cmd+S to save now')
                      : 'This edit was confirmed by the database'
                  }
                >
                  {saveState === 'rejected'
                    ? 'Not saved'
                    : saveState === 'unsaved'
                    ? (typeof navigator !== 'undefined' && !navigator.onLine ? 'Unsaved (offline queued)' : 'Saving…')
                    : 'Saved'}
                </span>
              )}
              <span
                className="inline-flex items-center px-2 py-0.5 rounded text-[11px] bg-muted/60 text-muted-foreground border border-border/50"
                title="Word count and estimated playback time at 150 words per minute"
              >
                {contentStats.words} words · ~{contentStats.minutes} min
              </span>
            </div>
            {!compact && <p className="text-sm text-muted-foreground">
              Course: {course.title}{heading ? ` · Topic: ${heading}` : ''}
            </p>}

          </div>
          
          <div className="flex items-center gap-2 flex-shrink-0">
            {/* Draft/Published Toggle */}
            {canEditContent && (
              <div className="flex items-center gap-2 p-2 rounded-lg bg-muted/50 border border-border/50">
                <label className="text-sm text-muted-foreground">{(topic as any).status === 'draft' ? 'Draft' : 'Published'}</label>
                <Switch
                  checked={(topic as any).status !== 'draft'}
                  onCheckedChange={async (checked) => {
                    await updateTopic(topicId, { status: checked ? 'published' : 'draft' } as any);
                  }}
                />
              </div>
            )}
            {/* Podcast Mode Toggle */}
            {canEditContent && (!compact || editorTab === 'podcast') && (
              <div className="flex items-center gap-2 p-2 rounded-lg bg-muted/50 border border-border/50 flex-wrap">
                <Headphones className="h-4 w-4 text-muted-foreground" />
                <label className="text-sm text-muted-foreground">{older ? 'Podcast:' : 'Podcast'}</label>
                {!older ? (
                  <Switch
                    aria-label="Play this page in the podcast"
                    checked={topic.podcast_mode ?? false}
                    onCheckedChange={async (checked) => { await updateTopic(topicId, { podcast_mode: checked, podcast_regular_enabled: checked, podcast_canvas_enabled: checked } as any); }}
                  />
                ) : <>
                <div className="flex items-center gap-1.5" title="Play this page in the classic media+script podcast">
                  <span className="text-xs">Regular</span>
                  <Switch
                    checked={
                      (topic as any).podcast_regular_enabled ??
                      (topic.podcast_mode ?? false)
                    }
                    onCheckedChange={async (checked) => {
                      const canvas = (topic as any).podcast_canvas_enabled ?? false;
                      await updateTopic(topicId, {
                        podcast_regular_enabled: checked,
                        podcast_mode: checked || canvas,
                      } as any);
                    }}
                  />
                </div>
                <div className="flex items-center gap-1.5" title="Play this page as a cinematic canvas podcast">
                  <span className="text-xs">Canvas</span>
                  <Switch
                    checked={(topic as any).podcast_canvas_enabled ?? false}
                    onCheckedChange={async (checked) => {
                      const regular =
                        (topic as any).podcast_regular_enabled ??
                        (topic.podcast_mode ?? false);
                      await updateTopic(topicId, {
                        podcast_canvas_enabled: checked,
                        podcast_mode: checked || regular,
                      } as any);
                    }}
                  />
                </div>
                </>}
              </div>
            )}
            {/* History */}
            <button
              onClick={() => setShowHistory(true)}
              className="flex items-center gap-2 p-2 rounded-lg bg-muted/50 hover:bg-muted border border-border/50 text-sm text-muted-foreground transition-colors min-h-[44px]"
              title="View revision history"
            >
              <History className="h-4 w-4" />
              <span className="hidden sm:inline">History</span>
              {revisions.length > 0 && (
                <span className="px-1.5 py-0.5 rounded text-[11px] bg-primary/20 text-primary font-semibold">{revisions.length}</span>
              )}
            </button>
          </div>
        </div>



        {/* Grouped action bar — Insert · AI · Appearance · Layout.
            Keeps the authoring surface to a single row on desktop and scrolls
            cleanly on mobile instead of wrapping into a ragged button wall. */}
        {canEditContent && (
          <div className="mb-4 flex flex-wrap items-center gap-2 rounded-xl border border-border/50 bg-muted/30 p-1.5">
            {/* Insert */}
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button className="flex-shrink-0 flex items-center gap-1.5 px-3 py-2 rounded-lg bg-background/70 hover:bg-background border border-border/50 text-sm transition-colors min-h-[40px]">
                  <Plus className="h-4 w-4" /> Insert <ChevronDown className="h-3 w-3 opacity-60" />
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="start" className="w-56 bg-popover">
                <DropdownMenuItem onClick={insertMediaPlaceholder}>
                  <LinkIcon className="h-4 w-4 mr-2" /> Link media from library
                </DropdownMenuItem>
                <DropdownMenuItem onClick={insertQuiz}>
                  <CircleHelp className="h-4 w-4 mr-2" /> Question with answer
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => void insertCompare()}>
                  <SquareSplitHorizontal className="h-4 w-4 mr-2" /> Before and after
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => setShowTemplatesGallery(true)}>
                  <LayoutGrid className="h-4 w-4 mr-2" /> Content templates
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>

            {/* AI */}
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button
                  disabled={isGenerating || isSuggestingImages}
                  className="flex-shrink-0 flex items-center gap-1.5 px-3 py-2 rounded-lg bg-primary hover:bg-primary/90 text-primary-foreground text-sm transition-colors min-h-[40px] disabled:opacity-50"
                >
                  {isGenerating || isSuggestingImages
                    ? <Loader2 className="h-4 w-4 animate-spin" />
                    : <Sparkles className="h-4 w-4" />}
                  AI <ChevronDown className="h-3 w-3 opacity-70" />
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="start" className="w-56 bg-popover">
                <DropdownMenuItem onClick={handleGenerateContent}>
                  <Sparkles className="h-4 w-4 mr-2" /> Generate content
                </DropdownMenuItem>
                <DropdownMenuItem onClick={handleSuggestImages}>
                  <Wand2 className="h-4 w-4 mr-2" /> Suggest images
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>

            {/* Appearance — portalled popover so it is never clipped by this
                horizontally scrollable action bar. */}
            <Popover open={bgOpen} onOpenChange={setBgOpen}>
              <PopoverTrigger asChild>
                <button
                  className="flex-shrink-0 flex items-center gap-1.5 px-3 py-2 rounded-lg bg-background/70 hover:bg-background border border-border/50 text-sm transition-colors min-h-[40px]"
                  title="Card background — matches Canvas / Cinematic"
                >
                  <span className="h-4 w-4 rounded border border-border" style={{ background: effectiveBg.color }} />
                  <Palette className="h-4 w-4" />
                  <span className="hidden sm:inline">Appearance</span>
                  <ChevronDown className="h-3 w-3 opacity-60" />
                </button>
              </PopoverTrigger>
              <PopoverContent align="start" className="w-64 p-3 space-y-2 z-50">
                  <div className="text-xs font-semibold">Card background</div>
                  <div className="grid grid-cols-8 gap-1.5">
                    {['#ffffff','#f5f5f4','#fef3c7','#dbeafe','#dcfce7','#fce7f3','#111827','#0f172a'].map((c) => (
                      <button
                        key={c}
                        onClick={() => { setTopicBgColor(c); setBgOpen(false); }}
                        className="h-6 w-6 rounded border border-border"
                        style={{ background: c }}
                        title={c}
                      />
                    ))}
                  </div>
                  <label className="flex items-center gap-2 text-xs">
                    <span>Custom</span>
                    <input
                      type="color"
                      value={effectiveBg.color?.startsWith('#') ? effectiveBg.color : '#ffffff'}
                      onChange={(e) => setTopicBgColor(e.target.value)}
                      className="h-7 w-10 cursor-pointer bg-transparent border border-border rounded"
                    />
                  </label>
                  <button
                    onClick={() => { clearTopicBg(); setBgOpen(false); }}
                    className="w-full text-xs px-2 py-1.5 rounded bg-muted hover:bg-muted/80"
                  >
                    Use course default
                  </button>
                  <div className="pt-1 border-t border-border/60 space-y-1">
                    <TextStylePresetList value={textTemplateId} onApply={setTopicTextTemplate} />
                    {textTemplateId && textTemplateId !== 'default' && (
                      <button
                        onClick={() => setTopicTextTemplate('default')}
                        className="w-full text-xs px-2 py-1.5 rounded bg-muted hover:bg-muted/80"
                      >
                        Reset text style
                      </button>
                    )}
                  </div>
                  <p className="text-[11px] text-muted-foreground leading-snug">
                    Same background and text style render in Canvas Editor, Cinematic, Presenter and Podcast.
                  </p>
              </PopoverContent>
            </Popover>


            <span className="mx-0.5 h-6 w-px bg-border flex-shrink-0" />

            {/* Layout mode */}
            <button
              onClick={toggleFreePlacement}
              className={cn(
                'flex-shrink-0 flex items-center gap-1.5 px-3 py-2 rounded-lg border text-sm transition-colors min-h-[40px]',
                freePlacement
                  ? 'bg-primary/15 border-primary/50 text-primary'
                  : 'bg-background/70 hover:bg-background border-border/50'
              )}
              title="Switch between flowing text and free placement"
            >
              {freePlacement ? <Move className="h-4 w-4" /> : <AlignLeft className="h-4 w-4" />}
              <span className="hidden sm:inline">{freePlacement ? 'Free placement' : 'Flowing text'}</span>
            </button>
            {!freePlacement && (
              <button onClick={() => void tidyThis()} title="Even title, text and picture sizes on this page" className="tap-press flex min-h-[40px] flex-shrink-0 items-center gap-1.5 rounded-lg border border-border/50 bg-background/70 px-3 py-2 text-sm hover:bg-background">
                <Wand2 className="h-4 w-4" />Tidy
              </button>
            )}
            <TeachBar topic={topic} onSave={(extras) => void updateTopic(topicId, { extras } as any)} />

            {!compact && (<>
            <span className="flex-1" />

            <button
              type="button"
              onClick={() => setPreviewVisible((visible) => !visible)}
              aria-expanded={previewVisible}
              className="tap-press hidden lg:flex min-h-[40px] flex-shrink-0 items-center gap-1.5 squircle-sm px-3 py-2 text-sm text-muted-foreground hover:bg-background hover:text-foreground"
            >
              <MonitorPlay className="h-4 w-4" /> {previewVisible ? 'Hide preview' : 'Show preview'}
            </button>
              <button
                type="button"
                onClick={() => setMobilePreviewOpen(true)}
                className="flex lg:hidden min-h-[40px] flex-shrink-0 items-center gap-1.5 rounded-lg bg-primary px-3 py-2 text-sm text-primary-foreground"
              >
                <MonitorPlay className="h-4 w-4" /> Preview
              </button>
            </>)}
          </div>
        )}

        {/* AI Image Suggestions Panel */}
        {showImageSuggestions && (
          <div className="mb-6 p-3 sm:p-4 rounded-lg bg-muted/50 border border-border/50">
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-sm font-semibold flex items-center gap-2">
                <Wand2 className="h-4 w-4 text-primary" />
                AI Image Suggestions
              </h3>
              <button
                onClick={() => { setShowImageSuggestions(false); setImageSuggestions(null); }}
                className="p-2 hover:bg-muted rounded min-h-[44px] min-w-[44px] flex items-center justify-center"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {isSuggestingImages ? (
              <div className="flex items-center justify-center py-8">
                <Loader2 className="h-6 w-6 animate-spin text-primary" />
                <span className="ml-2 text-sm text-muted-foreground">Searching library...</span>
              </div>
            ) : imageSuggestions ? (
              <div className="space-y-4">
                {/* Library Matches */}
                {imageSuggestions.libraryMatches.length > 0 && (
                  <div>
                    <p className="text-xs text-muted-foreground mb-2">Found in your library:</p>
                    <div className={cn("grid gap-2", isMobile ? "grid-cols-2" : "grid-cols-4")}>
                      {imageSuggestions.libraryMatches.map((match) => {
                        const isAlreadyLinked = attachedMedia.some(m => m.id === match.id);
                        return (
                          <div key={match.id} className="relative group">
                            <img 
                              src={match.url} 
                              alt={match.display_name} 
                              className="w-full h-20 object-cover rounded border border-border/50"
                            />
                            {!isAlreadyLinked ? (
                              <button
                                onClick={() => handleLinkSuggestedMedia(match.id, match.display_name)}
                                className="absolute inset-0 bg-primary/80 text-primary-foreground opacity-0 group-hover:opacity-100 transition-opacity rounded flex items-center justify-center text-xs font-medium min-h-[44px]"
                              >
                                <LinkIcon className="h-3 w-3 mr-1" />
                                Link
                              </button>
                            ) : (
                              <div className="absolute top-1 right-1 bg-green-500 rounded-full p-0.5">
                                <Check className="h-3 w-3 text-white" />
                              </div>
                            )}
                            <p className="text-[11px] text-muted-foreground truncate mt-1">{match.display_name}</p>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* AI Generated Image */}
                {imageSuggestions.generatedImage && (
                  <div>
                    <p className="text-xs text-muted-foreground mb-2">AI Generated:</p>
                    <div className="relative inline-block">
                      <img 
                        src={imageSuggestions.generatedImage} 
                        alt="AI Generated" 
                        className={cn("h-32 object-cover rounded border border-primary/50", isMobile ? "max-w-full" : "max-w-xs")}
                      />
                      <button
                        onClick={handleSaveGeneratedImage}
                        disabled={isSavingImage}
                        className="absolute bottom-2 right-2 px-2 py-1 bg-primary text-primary-foreground rounded text-xs flex items-center gap-1 hover:bg-primary/90 disabled:opacity-50 min-h-[32px]"
                      >
                        {isSavingImage ? (
                          <Loader2 className="h-3 w-3 animate-spin" />
                        ) : (
                          <Download className="h-3 w-3" />
                        )}
                        Save to Library
                      </button>
                    </div>
                  </div>
                )}

                {/* Generate Button */}
                {!imageSuggestions.generatedImage && (
                  <button
                    onClick={handleGenerateImage}
                    disabled={isGeneratingImage}
                    className="flex items-center gap-2 px-3 py-2 rounded-lg bg-primary/20 hover:bg-primary/30 border border-primary/50 text-sm transition-colors disabled:opacity-50 min-h-[44px]"
                  >
                    {isGeneratingImage ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Sparkles className="h-4 w-4 text-primary" />
                    )}
                    Generate New Image with AI
                  </button>
                )}

                {/* Keywords suggestion */}
                {imageSuggestions.suggestions?.keywords && imageSuggestions.suggestions.keywords.length > 0 && (
                  <div className="text-xs text-muted-foreground">
                    <p className="mb-1">Search keywords: {imageSuggestions.suggestions.keywords.join(', ')}</p>
                    {imageSuggestions.suggestions.description && (
                      <p className="italic">{imageSuggestions.suggestions.description}</p>
                    )}
                  </div>
                )}
              </div>
            ) : null}
          </div>
        )}

        {/* Workspace tabs — Content / Podcast / Media stay one screen high. */}
        <div className="mt-3 flex items-center gap-1 border-b border-border/60">
          {([
            { id: 'content' as const, label: 'Content', icon: AlignLeft },
            { id: 'podcast' as const, label: 'Podcast', icon: Headphones },
            { id: 'media' as const, label: `Media${attachedMedia.length ? ` (${attachedMedia.length})` : ''}`, icon: Image },
          ]).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => { setEditorTab(tab.id); localStorage.setItem('inkd.editor.tab', tab.id); }}
              className={cn(
                'inline-flex items-center gap-1.5 px-3 py-2 text-sm border-b-2 -mb-px transition-colors min-h-[40px]',
                editorTab === tab.id
                  ? 'border-primary text-primary font-medium'
                  : 'border-transparent text-muted-foreground hover:text-foreground'
              )}
            >
              <tab.icon className="h-4 w-4" /> {tab.label}
            </button>
          ))}
        </div>

        {editorTab === 'content' && (
        <div className={cn('grid items-start gap-4 pt-4 pb-6', previewVisible && 'lg:grid-cols-[minmax(0,3fr)_minmax(280px,2fr)]')}>
          {/* Stable authoring surface — device buttons never resize this. */}
          <div className="w-full min-w-0">
            <div className="w-full overflow-x-auto pb-2 scrollbar-thin">
        <div
          className={cn('inkd-text-template relative min-w-0', !(freePlacement && pageHost) && 'rounded-xl p-3 border border-border/60 shadow-lg shadow-black/10')}
          style={{
            background: freePlacement && pageHost ? undefined : effectiveBg.url
              ? `center/cover no-repeat url(${effectiveBg.url})`
              : effectiveBg.color,
            width: freePlacement ? '100%' : `min(100%, ${slideWidth}px)`,
          }}
        >
          {templateStyles && (
            <style dangerouslySetInnerHTML={{ __html: templateStyles }} />
          )}
          {freePlacement ? (
            <StagePlacementLayer
              content={currentContent}
              onChange={handleContentChange}
              disabled={!canEditContent}
              onUploadImage={canEditContent ? handleUploadImage : undefined}
              onPickFromLibrary={canEditContent ? pickImageFromLibrary : undefined}
              onDropHere={canEditContent ? dropHere : undefined}
              host={pageHost}
            />
          ) : (
              <SimpleRichTextEditor
                content={currentContent}
                onChange={handleContentChange}
                placeholder="Type, paste a screenshot, or drop an image / GIF…"
                disabled={!canEditContent}
                className="bg-transparent"
                onUploadImage={canEditContent ? handleUploadImage : undefined}
                onPickFromLibrary={canEditContent ? pickImageFromLibrary : undefined}
                onDropHere={canEditContent ? dropHere : undefined}
              />
          )}
        </div>
            </div>
          </div>
          {previewVisible && (
            <LivePlaybackPreview
              course={course}
              topic={topic}
              content={currentContent}
              background={effectiveBg}
              device={previewDevice}
              mode={previewMode}
              onDeviceChange={(device) => {
                setPreviewDevice(device);
                localStorage.setItem('inkd.editor.device', device);
              }}
              onModeChange={setPreviewMode}
              className="hidden lg:flex min-w-0 sticky top-2 h-[min(68vh,680px)] overflow-hidden rounded-lg border border-border/60 shadow-sm"
            />
          )}
        </div>
        )}
        {editorTab === 'content' && <PageNotes key={topicId} pageId={topicId} value={topic.presenter_notes ?? ''} canEdit={canEditContent} onSave={(id, presenter_notes) => updateTopic(id, { presenter_notes })} />}

        {editorTab === 'podcast' && (
          <div className="pt-4 pb-6 space-y-6">
            {!topic.podcast_mode && (
              <p className="text-sm text-muted-foreground">
                This page is not in the podcast. Switch on Podcast at the top to give it a voice, yours or the computer’s.
              </p>
            )}

            {/* Write / Link media — one surface at a time, so the sentence list
                never doubles the height of the script editor. */}
            {topic.podcast_mode && canEditContent && (
              <div className="flex flex-wrap items-center gap-2">
                <div className="inline-flex rounded-lg border border-border/60 bg-muted/40 p-0.5">
                  {([
                    { id: 'write' as const, label: 'Write', hint: 'Compose the narration script' },
                    { id: 'link' as const, label: 'Link media', hint: 'Attach media to individual sentences' },
                    { id: 'languages' as const, label: 'Languages', hint: 'Prepare narration in other languages' },
                  ]).map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => setPodcastPane(t.id)}
                      title={t.hint}
                      className={cn(
                        'px-3 py-1.5 text-xs font-medium rounded-md transition-colors',
                        podcastPane === t.id ? 'bg-background shadow-sm text-foreground' : 'text-muted-foreground hover:text-foreground',
                      )}
                    >
                      {t.label}
                    </button>
                  ))}
                </div>
                {podcastDrift > 0 && (
                  <button
                    type="button"
                    onClick={() => setPodcastPane('link')}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded text-[11px] font-medium bg-amber-500/10 text-amber-600 border border-amber-500/30"
                  >
                    {podcastDrift} cue{podcastDrift === 1 ? '' : 's'} need review
                  </button>
                )}
              </div>
            )}

            {/* Podcast Script Editor (shown when podcast mode is ON) */}
            {topic.podcast_mode && canEditContent && podcastPane === 'write' && (
              <div>
                <PageVoice course={course} page={topic} voices={voices} upload={uploadMedia} patchMedia={patchMedia} say={addToast} save={(p, changes) => updateTopic(p.id, changes as any)} />
                <div className="flex items-center gap-2 mb-2">
                  <Headphones className="h-4 w-4 text-primary" />
                  <h3 className="text-sm font-semibold">Podcast Script</h3>
                  <span className="text-xs text-muted-foreground hidden sm:inline">What the voice says on this page</span>
                  {!hasScript(topic as any) && !!scriptFromPage(topic.content) && (
                    <button type="button" onClick={() => { const words = scriptFromPage(topic.content); handlePodcastScriptChange(words); void updateTopic(topicId, { podcast_script: words }); }} className="tap-press ml-auto h-9 squircle-sm bg-secondary px-3 text-sm font-medium hover:bg-secondary/80">Use the words on the page</button>
                  )}
                </div>
                <SimpleRichTextEditor
                  content={(topic as any).podcast_script || ''}
                  onChange={handlePodcastScriptChange}
                  placeholder={voiceOf(topic) ? 'Your recording is enough. Words here help pictures follow along and let the computer read other languages.' : 'Without words here the page is shown silently.'}
                  disabled={!canEditContent}
                  className="bg-primary/5 border border-primary/20"
                />
              </div>
            )}

            {/* Sentence-Media Linker for Podcast Mode */}
            {topic.podcast_mode && canEditContent && podcastPane === 'link' && (
              <div className="p-3 sm:p-4 bg-primary/5 border border-primary/20 rounded-lg">
                <SentenceMediaLinker
                  topicId={topicId}
                  content={(topic as any).podcast_script || topic.content || ''}
                  mediaItems={mediaItems}
                  attachedMedia={attachedMedia}
                  onDriftChange={setPodcastDrift}
                />
              </div>
            )}

            {/* Prepared narration languages. Same sentence order as the script,
                so linked media stays on the right sentence in every language. */}
            {topic.podcast_mode && canEditContent && podcastPane === 'languages' && (
              <div className="p-3 sm:p-4 bg-primary/5 border border-primary/20 rounded-lg">
                {translationQueueStatus && (
                  <p className="mb-2 text-xs text-muted-foreground">{translationQueueStatus}</p>
                )}
                <TopicLanguagesPanel
                  topicId={topicId}
                  content={(topic as any).podcast_script || topic.content || ''}
                  canEdit={canEditContent}
                />
              </div>
            )}


          </div>
        )}

        {editorTab === 'media' && (
          <div className="pt-4 pb-6">
            {canEditContent && (
              <button
                type="button"
                onClick={insertMediaPlaceholder}
                className="mb-2 inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-muted hover:bg-muted/80 text-sm transition-colors min-h-[40px]"
              >
                <LinkIcon className="h-4 w-4" /> Link media from library
              </button>
            )}
            {attachedMedia.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                No media linked yet. Linked media plays alongside this page in Presenter and Podcast.
              </p>
            ) : (
              <DraggableMediaGrid
                media={attachedMedia}
                onReorder={async (mediaIds) => {
                  await reorderTopicMedia(topicId, mediaIds);
                  addToast('Media order updated', 'success');
                }}
                onUnlink={handleUnlinkMedia}
                canEdit={canEditContent}
              />
            )}
          </div>
        )}
      </div>

      {/* Media Selection Modal */}
      {showMediaModal && (
        <MediaSelectionModal
          mediaItems={mediaModalMode === 'insert' ? mediaItems.filter((m) => m.type === 'image') : mediaItems.filter(m => !attachedMedia.some(a => a.id === m.id))}
          mode={mediaModalMode}
          title={pickerTitle}
          onSelect={handleMediaSelect}
          onClose={closeMediaModal}
        />
      )}

      {/* Content Templates Gallery */}
      <ContentTemplatesGallery
        open={showTemplatesGallery}
        onOpenChange={setShowTemplatesGallery}
        currentContent={topic.content || ''}
        attachedMedia={attachedMedia}
        courseTopics={course.topics?.map(t => ({ id: t.id, content: t.content })) || []}
        getMediaForTopic={getMediaForTopic}
        onBatchUpdate={async (updates) => {
          for (const u of updates) {
            await updateTopic(u.topicId, { content: u.content });
          }
          addToast(`Layout applied to ${updates.length} pages`, 'success');
        }}
        onInsert={(html) => {
          if (!canEditContent || !topic) return;
          const beforeTopic: Topic = { ...topic, content: lastSavedContentRef.current };
          const afterTopic: Topic = { ...topic, content: html };
          recordTopicUpdate(beforeTopic, afterTopic);
          lastSavedContentRef.current = html;
          updateTopic(topicId, { content: html });
          addToast('Layout applied', 'success');
        }}
      />

      {/* Revision History Sheet */}
      <Sheet open={showHistory} onOpenChange={setShowHistory}>
        <SheetContent side="right" className="w-full sm:max-w-md p-0 flex flex-col">
          <SheetHeader className="p-4 border-b border-border/50">
            <SheetTitle className="flex items-center gap-2 text-base">
              <History className="h-4 w-4 text-primary" />
              Revision History
            </SheetTitle>
            <p className="text-xs text-muted-foreground text-left">
              Auto-saved snapshots while you edit. The latest 20 are kept.
            </p>
          </SheetHeader>
          <div className="flex-1 overflow-y-auto scrollbar-thin p-3 space-y-2">
            {revisionsLoading ? (
              <SectionSkeleton rows={5} />
            ) : revisions.length === 0 ? (
              <p className="text-sm text-muted-foreground text-center py-8">
                No revisions yet — keep editing and snapshots appear here automatically.
              </p>
            ) : (
              revisions.map((rev, idx) => {
                const ts = new Date(rev.created_at);
                const preview = (rev.content || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 140);
                return (
                  <div key={rev.id} className="p-3 rounded-lg border border-border/50 bg-card/50 hover:bg-card transition-colors">
                    <div className="flex items-center justify-between gap-2 mb-1">
                      <span className="text-xs font-medium text-foreground">
                        {idx === 0 ? 'Latest snapshot' : `${ts.toLocaleString()}`}
                      </span>
                      <button
                        onClick={() => setPendingRestore({ id: rev.id, title: rev.title || topic.title })}
                        disabled={!canEditContent}
                        className="flex items-center gap-1 px-2 py-1 rounded text-xs bg-primary/10 hover:bg-primary/20 text-primary disabled:opacity-50"
                        title="Restore this revision"
                      >
                        <RotateCcw className="h-3 w-3" />
                        Restore
                      </button>
                    </div>
                    {rev.title && rev.title !== topic.title && (
                      <p className="text-[11px] text-muted-foreground mb-1">Title: <span className="italic">{rev.title}</span></p>
                    )}
                    <p className="text-xs text-muted-foreground line-clamp-3">
                      {preview || <span className="italic">(empty content)</span>}
                    </p>
                  </div>
                );
              })
            )}
          </div>
          <div className="p-3 border-t border-border/50">
            <button
              onClick={() => {
                lastSnapshotAtRef.current = 0;
                maybeSnapshot();
                addToast('Snapshot saved', 'success');
                setTimeout(() => void refreshRevisions(), 300);
              }}
              disabled={!canEditContent}
              className="w-full px-3 py-2 rounded-lg bg-primary text-primary-foreground text-sm font-medium hover:bg-primary/90 disabled:opacity-50 min-h-[44px]"
            >
              Save snapshot now
            </button>
          </div>
        </SheetContent>
      </Sheet>

      <Sheet open={mobilePreviewOpen} onOpenChange={setMobilePreviewOpen}>
        <SheetContent side="bottom" className="h-[92dvh] p-0">
          <SheetHeader className="border-b border-border/60 p-3 text-left">
            <SheetTitle className="flex items-center gap-2 text-base">
              <MonitorPlay className="h-4 w-4 text-primary" /> Live playback preview
            </SheetTitle>
          </SheetHeader>
          <LivePlaybackPreview
            course={course}
            topic={topic}
            content={currentContent}
            background={effectiveBg}
            device={previewDevice}
            mode={previewMode}
            onDeviceChange={(device) => {
              setPreviewDevice(device);
              localStorage.setItem('inkd.editor.device', device);
            }}
            onModeChange={setPreviewMode}
            className="h-[calc(92dvh-57px)]"
          />
        </SheetContent>
      </Sheet>

      <ConfirmDialog
        open={!!pendingRestore}
        onOpenChange={(o) => !o && setPendingRestore(null)}
        title="Restore revision?"
        description="This will replace the current content with the selected revision. The current state is auto-snapshotted first so you can roll back."
        confirmLabel="Restore"
        onConfirm={async () => {
          if (!pendingRestore) return;
          const rev = revisions.find(r => r.id === pendingRestore.id);
          if (rev) await handleRestoreRevision(rev);
          setPendingRestore(null);
        }}
      />
    </div>
  );
}

interface MediaSelectionModalProps {
  mediaItems: MediaItem[];
  onSelect: (media: MediaItem[]) => void;
  onClose: () => void;
  /** 'insert' picks a single image to drop into the slide. */
  mode?: 'link' | 'insert';
  title?: string;
}

function MediaSelectionModal({ mediaItems, onSelect, onClose, mode = 'link', title }: MediaSelectionModalProps) {
  const [search, setSearch] = useState('');
  const [searchMode, setSearchMode] = useState<SearchMode>('partial');
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const isMobile = useIsMobile();
  
  const filteredMedia = useMemo(() => {
    if (!search.trim()) return mediaItems;
    
    return mediaItems.filter(m => {
      const searchFields = [
        m.display_name,
        m.name,
        ...(m.tags || [])
      ];
      return matchesSearch(search, { mode: searchMode, fields: searchFields });
    });
  }, [mediaItems, search, searchMode]);

  const toggleSelection = (mediaId: string) => {
    if (mode === 'insert') {
      const picked = mediaItems.find(m => m.id === mediaId);
      if (picked) onSelect([picked]);
      return;
    }
    setSelectedIds(prev => {
      const next = new Set(prev);
      if (next.has(mediaId)) {
        next.delete(mediaId);
      } else {
        next.add(mediaId);
      }
      return next;
    });
  };

  const handleLinkSelected = () => {
    const selectedMedia = mediaItems.filter(m => selectedIds.has(m.id));
    onSelect(selectedMedia);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center">
      <div className="absolute inset-0 bg-background/80 backdrop-blur-sm" onClick={onClose} />
      <div className={cn(
        "glass-panel-elevated overflow-hidden animate-scale-in",
        isMobile ? "w-full h-full max-h-full" : "w-full max-w-2xl mx-4 max-h-[80vh]"
      )}>
        <div className="flex items-center justify-between p-3 sm:p-4 border-b border-border/50">
          <h3 className="font-semibold">
            {mode === 'insert' ? title || 'Insert image from library' : `Select Media (${selectedIds.size} selected)`}
          </h3>
          <button onClick={onClose} className="p-2 hover:bg-muted rounded-lg transition-colors min-h-[44px] min-w-[44px] flex items-center justify-center">
            <X className="h-5 w-5" />
          </button>
        </div>
        <div className="p-3 sm:p-4 border-b border-border/50">
          <div className="flex items-center gap-2">
            <div className="relative flex-1">
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search by name or tags..."
                className="w-full px-4 py-2 rounded-lg bg-muted border border-border/50 text-sm focus:outline-none focus:ring-2 focus:ring-primary/50 min-h-[44px]"
              />
            </div>
            <SearchModeToggle mode={searchMode} onModeChange={setSearchMode} />
          </div>
          <p className="text-[11px] text-muted-foreground mt-1">
            Searching names and tags • Mode: {searchMode}
          </p>
        </div>
        <div className={cn("p-3 sm:p-4 overflow-y-auto", isMobile ? "max-h-[calc(100vh-200px)]" : "max-h-[50vh]")}>
          {filteredMedia.length === 0 ? (
            <div className="text-center py-12 text-muted-foreground">
              <Image className="h-12 w-12 mx-auto mb-3 opacity-50" />
              <p>No media found</p>
              <p className="text-sm">Try a different search or upload media in the Library</p>
            </div>
          ) : (
            <div className={cn("grid gap-3", isMobile ? "grid-cols-2" : "grid-cols-3")}>
              {filteredMedia.map((media) => {
                const isSelected = selectedIds.has(media.id);
                return (
                  <button
                    key={media.id}
                    onClick={() => toggleSelection(media.id)}
                    className={`media-grid-item p-2 text-left relative ${isSelected ? 'ring-2 ring-primary' : ''}`}
                  >
                    {isSelected && (
                      <div className="absolute top-3 right-3 w-5 h-5 bg-primary rounded-full flex items-center justify-center z-10">
                        <span className="text-xs text-primary-foreground font-bold">✓</span>
                      </div>
                    )}
                    {media.type === 'image' ? (
                      <img src={media.url} alt={media.display_name} className="w-full h-24 object-cover rounded" />
                    ) : (
                      <div className="h-24 w-full overflow-hidden rounded"><MediaThumb item={media} /></div>
                    )}
                    <p className="text-xs text-muted-foreground truncate mt-1">{media.display_name}</p>
                    {media.tags && media.tags.length > 0 && (
                      <div className="flex flex-wrap gap-0.5 mt-1">
                        {media.tags.slice(0, 3).map(tag => (
                          <span key={tag} className="text-[11px] px-1 py-0.5 bg-muted rounded text-muted-foreground">
                            {tag}
                          </span>
                        ))}
                        {media.tags.length > 3 && (
                          <span className="text-[11px] text-muted-foreground">+{media.tags.length - 3}</span>
                        )}
                      </div>
                    )}
                  </button>
                );
              })}
            </div>
          )}
        </div>
        {selectedIds.size > 0 && (
          <div className="p-3 sm:p-4 border-t border-border/50 flex justify-end gap-2">
            <button
              onClick={() => setSelectedIds(new Set())}
              className="px-4 py-2 text-sm rounded-lg bg-muted hover:bg-muted/80 transition-colors min-h-[44px]"
            >
              Clear
            </button>
            <button
              onClick={handleLinkSelected}
              className="px-4 py-2 text-sm rounded-lg bg-primary hover:bg-primary/90 text-primary-foreground transition-colors min-h-[44px]"
            >
              Link {selectedIds.size} Media
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
