import { useState, useMemo, useCallback, useEffect } from 'react';
import { isWriteRejected } from '@/lib/db/write';
import { useAppContext } from '@/contexts/AppContext';
import { useCourses, Course, Topic } from '@/hooks/useCourses';
import { useMedia } from '@/hooks/useMedia';
import { useLicense } from '@/contexts/LicenseContext';
import { useToastContext } from '@/hooks/useToast.tsx';
import { useHistoryContext } from '@/contexts/HistoryContext';
import { Plus, ChevronRight, ChevronDown, BookOpen, FileText, Trash2, Copy, Edit2, GripVertical, Check, X, ArrowRight, ChevronsUpDown, ChevronsDownUp, FileUp, Clipboard, Save, LayoutTemplate, Eye, EyeOff, MoreVertical, Languages, Globe2, ArrowUp, ArrowDown, FilePlus2, Wand2 } from 'lucide-react';
import { TidyPagesDialog } from './TidyPagesDialog';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { cn } from '@/lib/utils';
import { MoveTopicDialog } from './course/MoveTopicDialog';
import { ImportCourseDialog } from './course/ImportCourseDialog';
import { CourseTemplatesDialog } from './course/CourseTemplatesDialog';
import { useOlderFormats } from '@/lib/olderFormats';
import { CourseLanguagesDialog } from './podcast/CourseLanguagesDialog';
import { useCourseTemplates } from '@/hooks/useCourseTemplates';
import { useGone, useUndoDelete } from '@/hooks/useUndoDelete';
import { useSettle } from '@/lib/feel';
import { PromptDialog } from '@/components/ui/prompt-dialog';
import { copySpace, saveOutline, useCourseOutline } from '@/hooks/useCourseOutline';
import { hasTopics, playsAsListed, type OutlineGroup } from '@/lib/space/outline';
import { onSpaceError } from '@/lib/space/store';

interface CourseSidebarProps {
  onTopicSelect?: () => void;
}

/** A row's icon; pointing at a row that can be dragged shows the grip in its place. */
function RowIcon({ icon: Icon, grip, className, color }: { icon: typeof FileText; grip: boolean; className?: string; color?: string | null }) {
  return (
    <span className="relative h-4 w-4 flex-shrink-0" aria-hidden="true">
      <Icon className={cn('h-4 w-4 transition-opacity', grip && 'group-hover:opacity-0', className)} style={color ? { color } : undefined} />
      {grip && <GripVertical className="absolute inset-0 h-4 w-4 cursor-grab text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100" />}
    </span>
  );
}

/** A list whose rows glide to their new places. */
function Settle({ className, children }: { className?: string; children: React.ReactNode }) {
  return <div ref={useSettle()} className={cn('relative', className)}>{children}</div>;
}

export function CourseSidebar({ onTopicSelect }: CourseSidebarProps = {}) {
  const older = useOlderFormats();
  const {
    selectedCourseId,
    setSelectedCourseId,
    selectedTopicId,
    setSelectedTopicId
  } = useAppContext();
  const {
    courses,
    addCourse,
    updateCourse,
    deleteCourse,
    duplicateCourse,
    addTopic,
    updateTopic,
    deleteTopic,
    duplicateTopic,
    moveTopic,
    copyTopic,
    reorderCourses
  } = useCourses();
  const { outlines, place, placeCopy, moveGroup, addGroup, renameGroup, removeGroup, playAsListed } = useCourseOutline();
  const {
    renameTagGlobally,
    duplicateTopicMedia
  } = useMedia();
  const {
    isLicenseValid,
    canEdit,
    canEditContent,
    readOnlyReason,
    canAccessCourse
  } = useLicense();
  const {
    addToast
  } = useToastContext();
  const {
    recordCourseCreate,
    recordCourseUpdate,
    recordCourseDelete,
    recordTopicCreate,
    recordTopicUpdate,
    recordTopicDelete
  } = useHistoryContext();

  useEffect(() => onSpaceError((m) => addToast(m, 'error')), [addToast]);

  const gone = useGone();
  const undoDelete = useUndoDelete();
  // Filter courses based on license permissions
  const accessibleCourses = useMemo(() => {
    return courses.filter(c => canAccessCourse(c.id) && !gone.has(`course:${c.id}`))
      .map(c => (c.topics?.some(t => gone.has(`topic:${t.id}`)) ? { ...c, topics: c.topics.filter(t => !gone.has(`topic:${t.id}`)) } : c));
  }, [courses, canAccessCourse, gone]);

  // Creating new courses/topics is scoped to the user's OWN tenant, so the
  // null-owner form of the check is what gates the "+" affordances.
  const hasEditPermission = isLicenseValid && canEditContent(null);
  /**
   * Content-scoped: a course shared from another tenant is read-only, even for
   * an editor. Mirrors `can_write_tenant(auth.uid(), admin_name)`.
   */
  const canEditCourse = useCallback(
    (course?: Course | { admin_name?: string | null } | null) =>
      isLicenseValid && canEditContent((course as any)?.admin_name ?? null),
    [isLicenseValid, canEditContent],
  );
  const courseReadOnlyReason = useCallback(
    (course?: Course | { admin_name?: string | null } | null) =>
      readOnlyReason((course as any)?.admin_name ?? null),
    [readOnlyReason],
  );
  const [expandedCourses, setExpandedCourses] = useState<Set<string>>(new Set());
  const [isAddingCourse, setIsAddingCourse] = useState(false);
  const [newCourseTitle, setNewCourseTitle] = useState('');
  /** Where a new page is being named: a course, and one of its topics or null for its end. */
  const [addingPage, setAddingPage] = useState<{ courseId: string; groupId: string | null } | null>(null);
  const [addingGroupFor, setAddingGroupFor] = useState<string | null>(null);
  const [newGroupTitle, setNewGroupTitle] = useState('');
  const [editingGroupId, setEditingGroupId] = useState<string | null>(null);
  const [collapsedGroups, setCollapsedGroups] = useState<Set<string>>(new Set());
  const [draggedGroup, setDraggedGroup] = useState<{ groupId: string; courseId: string } | null>(null);
  /** The row under a dragged one, and the side of it the drop goes to. */
  const [dropAt, setDropAt] = useState<{ id: string; side: 'before' | 'after' | 'into' } | null>(null);
  const [newTopicTitle, setNewTopicTitle] = useState('');
  const [editingCourseId, setEditingCourseId] = useState<string | null>(null);
  const [editingTopicId, setEditingTopicId] = useState<string | null>(null);
  const [editingTitle, setEditingTitle] = useState('');
  const [originalTitle, setOriginalTitle] = useState('');
  const [draggedCourse, setDraggedCourse] = useState<Course | null>(null);
  const [draggedTopic, setDraggedTopic] = useState<{
    topic: Topic;
    courseId: string;
  } | null>(null);

  // Move/Copy dialog state
  const [moveDialogOpen, setMoveDialogOpen] = useState(false);
  const [topicToMove, setTopicToMove] = useState<Topic | null>(null);
  const [sourceCourseForMove, setSourceCourseForMove] = useState<Course | null>(null);
  
  // Import course dialog state
  const [importDialogOpen, setImportDialogOpen] = useState(false);
  const [templatesDialogOpen, setTemplatesDialogOpen] = useState(false);
  const [langCourse, setLangCourse] = useState<Course | null>(null);
  const [tidyId, setTidyId] = useState<string | null>(null);
  const tidyCourse = tidyId ? courses.find((c) => c.id === tidyId) : null;
  const [templateCourse, setTemplateCourse] = useState<Course | null>(null);
  const { saveAsTemplate } = useCourseTemplates({ enabled: false });
  /** Gone from the list at once; moved to the archive when the time for Undo is over. */
  const setPendingDelete = (d: {type: 'course' | 'topic'; id: string; course?: Course; topic?: Topic; courseId?: string}) => {
    if (d.type === 'course') {
      if (selectedCourseId === d.id) { setSelectedCourseId(null); setSelectedTopicId(null); }
      undoDelete(`course:${d.id}`, `Course "${d.course?.title ?? ''}" deleted`, async () => { if (d.course) recordCourseDelete(d.course); await deleteCourse(d.id); }, { ms: 8000 });
    } else {
      if (selectedTopicId === d.id) setSelectedTopicId(null);
      undoDelete(`topic:${d.id}`, `Page "${d.topic?.title ?? ''}" deleted`, async () => { if (d.topic && d.courseId) recordTopicDelete(d.topic, d.courseId); await deleteTopic(d.id); });
    }
  };
  const [selectedTopicIds, setSelectedTopicIds] = useState<Set<string>>(new Set());

  const selectedTopics = useMemo(() => {
    const rows: { topic: Topic; courseId: string }[] = [];
    for (const course of accessibleCourses) {
      for (const topic of course.topics || []) {
        if (selectedTopicIds.has(topic.id)) rows.push({ topic, courseId: course.id });
      }
    }
    return rows;
  }, [accessibleCourses, selectedTopicIds]);

  const toggleTopicSelection = (topicId: string) => {
    setSelectedTopicIds(prev => {
      const next = new Set(prev);
      next.has(topicId) ? next.delete(topicId) : next.add(topicId);
      return next;
    });
  };

  const selectAllCourseTopics = (course: Course) => {
    setSelectedTopicIds(prev => {
      const next = new Set(prev);
      const ids = (course.topics || []).map(t => t.id);
      const allSelected = ids.length > 0 && ids.every(id => next.has(id));
      ids.forEach(id => allSelected ? next.delete(id) : next.add(id));
      return next;
    });
  };

  const applyBulkTopicUpdate = async (updates: Partial<Topic>, label: string) => {
    if (!hasEditPermission || selectedTopics.length === 0) return;
    try {
      await Promise.all(selectedTopics.map(({ topic }) => updateTopic(topic.id, updates as any)));
      addToast(`${label} applied to ${selectedTopics.length} page${selectedTopics.length === 1 ? '' : 's'}`, 'success');
    } catch {
      addToast('Failed to apply bulk page settings', 'error');
    }
  };

  const applyCoursePodcastMode = async (course: Course, updates: Partial<Topic>, label: string) => {
    const topics = course.topics || [];
    if (!hasEditPermission || topics.length === 0) return;
    try {
      await Promise.all(topics.map(topic => updateTopic(topic.id, updates as any)));
      addToast(`${label} applied to ${topics.length} page${topics.length === 1 ? '' : 's'}`, 'success');
    } catch {
      addToast('Failed to apply course podcast settings', 'error');
    }
  };

  const toggleExpand = (courseId: string) => {
    const newExpanded = new Set(expandedCourses);
    if (newExpanded.has(courseId)) {
      newExpanded.delete(courseId);
    } else {
      newExpanded.add(courseId);
    }
    setExpandedCourses(newExpanded);
  };
  const handleAddCourse = async () => {
    if (!hasEditPermission) {
      addToast('You need editor permissions to create courses', 'error');
      return;
    }
    if (newCourseTitle.trim()) {
      try {
        const course = await addCourse(newCourseTitle.trim());
        if (course) {
          setSelectedCourseId(course.id);
          recordCourseCreate(course);
          addToast(`Course "${newCourseTitle}" created`, 'success');
        }
        setNewCourseTitle('');
        setIsAddingCourse(false);
      } catch (err) {
        addToast('Failed to create course', 'error');
      }
    }
  };
  const handleAddTopic = async (courseId: string, groupId: string | null) => {
    if (!hasEditPermission) {
      addToast('You need editor permissions to add pages', 'error');
      return;
    }
    if (newTopicTitle.trim()) {
      try {
        const topic = await addTopic(courseId, newTopicTitle.trim());
        if (topic) {
          setSelectedCourseId(courseId);
          setSelectedTopicId(topic.id);
          recordTopicCreate(topic, courseId);
          await joinOutline(courseId, topic, (course) => place(course, topic.id, groupId));
          addToast(`Page "${newTopicTitle}" added`, 'success');
        }
        setNewTopicTitle('');
        setAddingPage(null);
        setExpandedCourses(prev => new Set([...prev, courseId]));
      } catch (err) {
        addToast('Failed to add page', 'error');
      }
    }
  };
  /** A page that has just been made finds its place in the course's topics, if it has any. */
  const joinOutline = async (courseId: string, topic: Topic, join: (course: Course) => Promise<void>) => {
    const course = courses.find(c => c.id === courseId);
    if (course && hasTopics(outlines.get(courseId) ?? [])) await join({ ...course, topics: [...(course.topics ?? []).filter(t => t.id !== topic.id), topic] });
  };
  const handleAddGroup = async (course: Course) => {
    const label = newGroupTitle.trim();
    setAddingGroupFor(null);
    setNewGroupTitle('');
    if (!label || !canEditCourse(course)) return;
    try {
      const groupId = await addGroup(course, label);
      // An empty topic asks for its first page straight away.
      setNewTopicTitle('');
      setAddingPage({ courseId: course.id, groupId });
      addToast(`Topic "${label}" added`, 'success');
    } catch {
      addToast('Failed to add topic', 'error');
    }
  };
  const handleRenameGroup = async (course: Course, group: OutlineGroup) => {
    const label = editingTitle.trim();
    setEditingGroupId(null);
    setEditingTitle('');
    if (label && label !== group.label) await renameGroup(course, group.id, label);
  };
  const handleRemoveGroup = async (course: Course, group: OutlineGroup) => {
    const undo = await removeGroup(course, group.id);
    addToast(`Topic "${group.label}" removed${group.topicIds.length ? '. Its pages are still here' : ''}`, 'info', { actionLabel: 'Undo', onAction: () => { undo(); }, durationMs: 8000 });
  };
  const handleMoveGroup = async (course: Course, groupId: string, targetId: string, side: 'before' | 'after') => {
    try {
      await moveGroup(course, groupId, targetId, side);
    } catch (err) {
      reportReorderFailure(err, 'Topic');
    }
  };
  const toggleGroup = (groupId: string) => {
    setCollapsedGroups(prev => {
      const next = new Set(prev);
      next.has(groupId) ? next.delete(groupId) : next.add(groupId);
      return next;
    });
  };
  const startAddingPage = (courseId: string, groupId: string | null) => {
    setNewTopicTitle('');
    setAddingPage({ courseId, groupId });
    setExpandedCourses(prev => new Set([...prev, courseId]));
    if (groupId) setCollapsedGroups(prev => new Set([...prev].filter(id => id !== groupId)));
  };
  const handleDuplicateCourse = async (courseId: string) => {
    try {
      const newCourse = await duplicateCourse(courseId, duplicateTopicMedia, (copyId, topicIds) => copySpace(courseId, copyId, topicIds));
      if (newCourse) {
        recordCourseCreate(newCourse);
      }
      addToast('Course duplicated with media', 'success');
    } catch (err) {
      addToast('Failed to duplicate course', 'error');
    }
  };
  const handleDuplicateTopic = async (topicId: string) => {
    try {
      const newTopic = await duplicateTopic(topicId, duplicateTopicMedia);
      if (newTopic) {
        await joinOutline(newTopic.course_id, newTopic, (course) => placeCopy(course, newTopic.id, topicId));
        recordTopicCreate(newTopic, newTopic.course_id);
      }
      addToast('Page duplicated with media', 'success');
    } catch (err) {
      addToast('Failed to duplicate page', 'error');
    }
  };
  const handleRenameCourse = async (courseId: string) => {
    const course = courses.find(c => c.id === courseId);
    if (editingTitle.trim() && course) {
      try {
        const beforeCourse = {
          ...course
        };
        await updateCourse(courseId, {
          title: editingTitle.trim()
        });
        recordCourseUpdate(beforeCourse, {
          ...course,
          title: editingTitle.trim()
        });
        addToast('Course renamed', 'success');
      } catch (err) {
        addToast('Failed to rename course', 'error');
      }
    }
    setEditingCourseId(null);
    setEditingTitle('');
  };
  const handleRenameTopic = async (topicId: string) => {
    // Find the topic
    let topic: Topic | undefined;
    let courseId: string | undefined;
    for (const c of courses) {
      const found = c.topics?.find(t => t.id === topicId);
      if (found) {
        topic = found;
        courseId = c.id;
        break;
      }
    }
    if (editingTitle.trim() && topic && courseId) {
      try {
        const beforeTopic = {
          ...topic
        };
        await updateTopic(topicId, {
          title: editingTitle.trim()
        });
        recordTopicUpdate(beforeTopic, {
          ...topic,
          title: editingTitle.trim()
        });

        // Also update the corresponding tag in media library
        if (originalTitle && editingTitle.trim().toLowerCase() !== originalTitle.toLowerCase()) {
          try {
            await renameTagGlobally(originalTitle.toLowerCase().trim(), editingTitle.trim().toLowerCase());
            addToast('Page renamed and tags updated', 'success');
          } catch {
            // Tag rename might fail if no media has that tag
            addToast('Page renamed', 'success');
          }
        } else {
          addToast('Page renamed', 'success');
        }
      } catch (err) {
        addToast('Failed to rename page', 'error');
      }
    }
    setEditingTopicId(null);
    setEditingTitle('');
    setOriginalTitle('');
  };
  const handleMoveTopic = async (topicId: string, targetCourseId: string) => {
    try {
      const moved = await moveTopic(topicId, targetCourseId);
      if (moved) await joinOutline(targetCourseId, moved, (course) => place(course, topicId, null));
      addToast('Page moved', 'success');
      // Update selection if needed
      if (selectedTopicId === topicId) {
        setSelectedCourseId(targetCourseId);
      }
      setExpandedCourses(prev => new Set([...prev, targetCourseId]));
    } catch (err) {
      addToast('Failed to move page', 'error');
    }
  };
  const handleCopyTopic = async (topicId: string, targetCourseId: string) => {
    try {
      const copy = await copyTopic(topicId, targetCourseId, duplicateTopicMedia);
      if (copy) await joinOutline(targetCourseId, copy, (course) => place(course, copy.id, null));
      addToast('Page copied with media', 'success');
      setExpandedCourses(prev => new Set([...prev, targetCourseId]));
    } catch (err) {
      addToast('Failed to copy page', 'error');
    }
  };
  const openMoveDialog = (topic: Topic, course: Course) => {
    setTopicToMove(topic);
    setSourceCourseForMove(course);
    setMoveDialogOpen(true);
  };
  const handleCourseDragStart = (course: Course) => {
    if (!canEditCourse(course)) return;
    setDraggedCourse(course);
  };
  /** A refused reorder must reach the user, not become an unhandled rejection. */
  const reportReorderFailure = (err: unknown, what: string) => {
    addToast(
      isWriteRejected(err)
        ? `${what} order not saved — the database refused it (no permission, or an item no longer exists)`
        : err instanceof Error && err.message.includes('only partly saved')
        ? err.message
        : `${what} order not saved — check your connection and try again`,
      'error',
    );
  };
  const handleCourseDrop = async (targetCourse: Course) => {
    if (!canEditCourse(targetCourse) || !canEditCourse(draggedCourse)) return;
    if (!draggedCourse || draggedCourse.id === targetCourse.id) return;
    const newOrder = courses.filter(c => c.id !== draggedCourse.id);
    const targetIndex = newOrder.findIndex(c => c.id === targetCourse.id);
    newOrder.splice(targetIndex, 0, draggedCourse);
    setDraggedCourse(null);
    try {
      await reorderCourses(newOrder);
    } catch (err) {
      reportReorderFailure(err, 'Course');
    }
  };
  const handleTopicDragStart = (topic: Topic, courseId: string) => {
    if (!canEditCourse(courses.find(c => c.id === courseId))) return;
    setDraggedTopic({
      topic,
      courseId
    });
  };
  const endDrag = () => { setDraggedTopic(null); setDraggedGroup(null); setDropAt(null); };
  /** Dragged down, a row lands below the one it is dropped on; dragged up, above it. */
  const sideOf = (course: Course, group: OutlineGroup, topicId?: string): 'before' | 'after' | 'into' | null => {
    const groups = outlines.get(course.id) ?? [];
    if (draggedGroup) {
      if (draggedGroup.courseId !== course.id || draggedGroup.groupId === group.id) return null;
      return groups.findIndex(g => g.id === draggedGroup.groupId) < groups.indexOf(group) ? 'after' : 'before';
    }
    if (!draggedTopic || draggedTopic.courseId !== course.id || draggedTopic.topic.id === topicId) return null;
    if (!topicId) return 'into';
    const from = group.topicIds.indexOf(draggedTopic.topic.id);
    return from >= 0 && from < group.topicIds.indexOf(topicId) ? 'after' : 'before';
  };
  const handleRowDragOver = (e: React.DragEvent, course: Course, group: OutlineGroup, topicId?: string) => {
    const side = sideOf(course, group, topicId);
    if (!side) return;
    e.preventDefault();
    e.stopPropagation();
    // A topic lands beside the whole other topic, so its heading shows where.
    const id = draggedGroup ? group.id : topicId ?? group.id;
    if (dropAt?.id !== id || dropAt.side !== side) setDropAt({ id, side });
  };
  const handleRowDrop = async (e: React.DragEvent, course: Course, group: OutlineGroup, topicId?: string) => {
    const side = sideOf(course, group, topicId);
    const topic = draggedTopic?.topic;
    const moving = draggedGroup;
    if (!topic && !moving) return; // a course being dragged is handled one level up
    e.stopPropagation();
    endDrag();
    if (!side || !canEditCourse(course)) return;
    if (moving) { await handleMoveGroup(course, moving.groupId, group.id, side as 'before' | 'after'); return; }
    const rest = group.topicIds.filter(id => id !== topic!.id);
    const beforeId = side === 'into' ? null : rest[rest.indexOf(topicId!) + (side === 'after' ? 1 : 0)] ?? null;
    try {
      await place(course, topic!.id, group.id, beforeId);
    } catch (err) {
      reportReorderFailure(err, 'Page');
    }
  };
  const dropLine = (id: string) => dropAt?.id !== id ? '' : dropAt.side === 'into' ? 'ring-2 ring-primary/60' : dropAt.side === 'before' ? 'shadow-[inset_0_2px_0_0_hsl(var(--primary))]' : 'shadow-[inset_0_-2px_0_0_hsl(var(--primary))]';
  const expandAll = () => {
    setExpandedCourses(new Set(accessibleCourses.map(c => c.id)));
  };
  const collapseAll = () => {
    setExpandedCourses(new Set());
  };
  const allExpanded = accessibleCourses.length > 0 && expandedCourses.size === accessibleCourses.length;

  // Handle course import from PDF/Word
  const handleImportCourse = async (courseName: string, topics: { title: string; content: string; tags: string[]; module?: string }[]) => {
    try {
      const course = await addCourse(courseName);
      if (course) {
        setSelectedCourseId(course.id);
        recordCourseCreate(course);
        
        // Add all pages
        const byModule = new Map<string, string[]>();
        for (const topicData of topics) {
          const topic = await addTopic(course.id, topicData.title);
          if (topic) {
            await updateTopic(topic.id, { content: topicData.content });
            if (topicData.module) byModule.set(topicData.module, [...(byModule.get(topicData.module) ?? []), topic.id]);
            recordTopicCreate(topic, course.id);
          }
        }
        
        if (byModule.size) await saveOutline(course.id, [...byModule].map(([label, topicIds]) => ({ label, topicIds })));

        setExpandedCourses(prev => new Set([...prev, course.id]));
        addToast(`Course "${courseName}" imported with ${topics.length} page${topics.length === 1 ? '' : 's'}`, 'success');
      }
    } catch (err) {
      addToast('Failed to import course', 'error');
      throw err;
    }
  };

  const renderPage = (course: Course, group: OutlineGroup, topic: Topic) => (
    <div key={topic.id} draggable={canEditCourse(course)}
      onDragStart={e => { e.stopPropagation(); handleTopicDragStart(topic, course.id); }}
      onDragOver={e => handleRowDragOver(e, course, group, topic.id)}
      onDrop={e => handleRowDrop(e, course, group, topic.id)}
      onDragEnd={endDrag}
      className={cn('tree-item group pl-2 pr-1', selectedTopicId === topic.id && 'active', draggedTopic?.topic.id === topic.id && 'opacity-50', dropLine(topic.id))}
      onClick={() => {
        setSelectedCourseId(course.id);
        setSelectedTopicId(topic.id);
        onTopicSelect?.();
      }}>
                        {canEditCourse(course) && <input type="checkbox" checked={selectedTopicIds.has(topic.id)} onChange={(e) => { e.stopPropagation(); toggleTopicSelection(topic.id); }} onClick={(e) => e.stopPropagation()} className="h-3.5 w-3.5 accent-primary flex-shrink-0" aria-label={`Select ${topic.title}`} />}
                        <RowIcon icon={FileText} grip={canEditCourse(course)} />
                        
                        {editingTopicId === topic.id ? <div className="flex-1 flex gap-1">
                            <input type="text" data-name-field onFocus={e => e.target.select()} value={editingTitle} onChange={e => setEditingTitle(e.target.value)} onKeyDown={e => {
                  if (e.key === 'Enter') handleRenameTopic(topic.id);
                  if (e.key === 'Escape') setEditingTopicId(null);
                }} onClick={e => e.stopPropagation()} className="flex-1 px-1 py-0.5 text-sm bg-muted rounded border border-border focus:outline-none" autoFocus maxLength={100} />
                            <button onClick={e => {
                  e.stopPropagation();
                  handleRenameTopic(topic.id);
                }} className="p-0.5">
                              <Check className="h-3 w-3 text-success" />
                            </button>
                          </div> : <>
                            {(topic as any).status === 'draft' && (
                              <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[11px] font-medium bg-muted text-muted-foreground border border-border/50 flex-shrink-0">Draft</span>
                            )}
                            <span className="flex-1 text-sm leading-snug break-words whitespace-normal line-clamp-2" title={topic.title}>{topic.title}</span>
                          </>}

                        {canEditCourse(course) && !editingTopicId && (
                          <DropdownMenu>
                            <DropdownMenuTrigger asChild>
                              <button onClick={e => e.stopPropagation()} className="opacity-0 group-hover:opacity-100 p-1 hover:bg-muted rounded transition-opacity flex-shrink-0" title="Actions">
                                <MoreVertical className="h-4 w-4" />
                              </button>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent align="end" className="w-48" onCloseAutoFocus={keepField}>
                              <DropdownMenuItem onClick={() => { setEditingTopicId(topic.id); setEditingTitle(topic.title); setOriginalTitle(topic.title); }}>
                                <Edit2 className="h-4 w-4 mr-2" /> Rename
                              </DropdownMenuItem>
                              <DropdownMenuItem onClick={() => handleDuplicateTopic(topic.id)}>
                                <Copy className="h-4 w-4 mr-2" /> Duplicate
                              </DropdownMenuItem>
                              {accessibleCourses.length > 1 && (
                                <DropdownMenuItem onClick={() => openMoveDialog(topic, course)}>
                                  <ArrowRight className="h-4 w-4 mr-2" /> Move / Copy
                                </DropdownMenuItem>
                              )}
                              <DropdownMenuItem onClick={() => { const newStatus = (topic as any).status === 'draft' ? 'published' : 'draft'; updateTopic(topic.id, { status: newStatus } as any); addToast(`Page ${newStatus === 'draft' ? 'set to draft' : 'published'}`, 'info'); }}>
                                {(topic as any).status === 'draft' ? <Eye className="h-4 w-4 mr-2" /> : <EyeOff className="h-4 w-4 mr-2" />}
                                {(topic as any).status === 'draft' ? 'Publish' : 'Set as Draft'}
                              </DropdownMenuItem>
                              <DropdownMenuItem onClick={() => { navigator.clipboard.writeText(topic.id); addToast('Page ID copied', 'success'); }}>
                                <Clipboard className="h-4 w-4 mr-2" /> Copy ID
                              </DropdownMenuItem>
                              <DropdownMenuSeparator />
                              <DropdownMenuItem onClick={(e) => { e.stopPropagation(); setPendingDelete({ type: 'topic', id: topic.id, topic, courseId: course.id }); }} className="text-destructive focus:text-destructive">
                                <Trash2 className="h-4 w-4 mr-2" /> Delete
                              </DropdownMenuItem>
                            </DropdownMenuContent>
                          </DropdownMenu>
                        )}
                      </div>
  );

  /** A closing menu hands the focus back to its button; a field it has just opened needs it more. */
  const keepField = (e: Event) => {
    const field = document.querySelector<HTMLInputElement>('[data-name-field]');
    if (field) { e.preventDefault(); field.focus(); }
  };

  /** The field a new page or topic is named in, where it is going to appear. */
  const nameField = (value: string, set: (v: string) => void, add: () => void, cancel: () => void, placeholder: string) => (
    <div className="px-2 py-1">
      <input type="text" data-name-field value={value} onChange={e => set(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') add(); if (e.key === 'Escape') cancel(); }} onBlur={cancel} placeholder={placeholder} aria-label={placeholder} className="w-full px-2 py-1 text-sm rounded bg-muted border border-border/50 focus:outline-none focus:ring-2 focus:ring-primary/50" autoFocus maxLength={100} />
    </div>
  );
  const pageField = (course: Course, groupId: string | null) => addingPage?.courseId === course.id && addingPage.groupId === groupId
    && nameField(newTopicTitle, setNewTopicTitle, () => handleAddTopic(course.id, groupId), () => setAddingPage(null), 'Page name...');

  const renderHeading = (course: Course, group: OutlineGroup, groups: OutlineGroup[]) => {
    const open = !collapsedGroups.has(group.id);
    const at = groups.indexOf(group);
    const editable = canEditCourse(course) && !!group.planet;
    return (
      <div draggable={editable && editingGroupId !== group.id}
        onDragStart={e => { e.stopPropagation(); setDraggedGroup({ groupId: group.id, courseId: course.id }); }}
        onDragOver={e => handleRowDragOver(e, course, group)}
        onDrop={e => handleRowDrop(e, course, group)}
        onDragEnd={endDrag}
        data-topic-heading={group.id}
        className={cn('tree-item group relative pl-1 pr-1 font-medium text-foreground', draggedGroup?.groupId === group.id && 'opacity-50', dropLine(group.id))}
        onClick={() => { if (editingGroupId !== group.id) toggleGroup(group.id); }}>
        <button type="button" aria-expanded={open} aria-label={`${open ? 'Close' : 'Open'} ${group.label}`} onClick={e => { e.stopPropagation(); toggleGroup(group.id); }} className="p-0.5 hover:bg-muted/50 rounded">
          <ChevronRight className={cn('h-4 w-4 transition-transform duration-200', open && 'rotate-90')} />
        </button>
        {group.planet && <RowIcon icon={Globe2} grip={editable} className="text-primary" color={group.planet.color} />}
        {editingGroupId === group.id ? (
          <input type="text" data-name-field onFocus={e => e.target.select()} value={editingTitle} onChange={e => setEditingTitle(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') handleRenameGroup(course, group); if (e.key === 'Escape') setEditingGroupId(null); }} onBlur={() => setEditingGroupId(null)} onClick={e => e.stopPropagation()} aria-label="Topic name" className="min-w-0 flex-1 px-1 py-0.5 text-sm bg-muted rounded border border-border focus:outline-none" autoFocus maxLength={100} />
        ) : (
          <span className="flex-1 text-sm leading-snug break-words line-clamp-2" title={group.label ?? undefined}>{group.label}</span>
        )}
        <span className={cn('text-xs font-normal text-muted-foreground tabular-nums', editable ? 'pointer-events-none -mr-6 transition-opacity group-hover:opacity-0 group-focus-within:opacity-0' : 'pr-2')} title={`${group.topicIds.length} page${group.topicIds.length === 1 ? '' : 's'}`}>{group.topicIds.length}</span>
        {editable && !editingGroupId && (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button onClick={e => e.stopPropagation()} className="opacity-0 group-hover:opacity-100 focus-visible:opacity-100 p-1 hover:bg-muted rounded transition-opacity flex-shrink-0" title="Actions">
                <MoreVertical className="h-4 w-4" />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-48" onCloseAutoFocus={keepField} onClick={e => e.stopPropagation()}>
              <DropdownMenuItem onClick={() => startAddingPage(course.id, group.id)}><FilePlus2 className="h-4 w-4 mr-2" /> Add page</DropdownMenuItem>
              <DropdownMenuItem onClick={() => { setEditingGroupId(group.id); setEditingTitle(group.label ?? ''); }}><Edit2 className="h-4 w-4 mr-2" /> Rename</DropdownMenuItem>
              <DropdownMenuItem disabled={at === 0} onClick={() => handleMoveGroup(course, group.id, groups[at - 1].id, 'before')}><ArrowUp className="h-4 w-4 mr-2" /> Move up</DropdownMenuItem>
              <DropdownMenuItem disabled={at === groups.length - 1} onClick={() => handleMoveGroup(course, group.id, groups[at + 1].id, 'after')}><ArrowDown className="h-4 w-4 mr-2" /> Move down</DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem onClick={() => handleRemoveGroup(course, group)}><X className="h-4 w-4 mr-2" /> Remove, keep pages</DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        )}
      </div>
    );
  };

  /** A course as an outline: topic headings with their pages, or a plain list when it has none. */
  const renderPages = (course: Course) => {
    const groups = outlines.get(course.id) ?? [];
    const pages = new Map((course.topics ?? []).map(t => [t.id, t]));
    const headed = hasTopics(groups);
    return (
      <div className={cn('mt-1 space-y-1', headed ? 'ml-4' : 'ml-6')}>
        {headed && !playsAsListed(course, groups) && (
          <div className="mx-2 rounded-md bg-muted/60 px-2 py-1.5 text-xs text-muted-foreground">
            In Slides and Podcast these pages play in a different order.
            {canEditCourse(course) && <button className="ml-1 font-medium text-primary hover:underline" onClick={() => playAsListed(course).catch(err => reportReorderFailure(err, 'Page'))}>Use this order</button>}
          </div>
        )}
        {groups.map(group => (
          <div key={group.id} className="space-y-1">
            {group.label && renderHeading(course, group, groups)}
            {!(group.label && collapsedGroups.has(group.id)) && (
              <Settle className={cn('space-y-1', group.label && 'ml-3 border-l border-border/60 pl-1')}>
                {group.topicIds.map(id => pages.get(id)).filter((t): t is Topic => !!t).map(topic => renderPage(course, group, topic))}
                {pageField(course, group.id)}
                {group.planet && !group.topicIds.length && addingPage?.groupId !== group.id && <p className="text-xs text-muted-foreground px-4 py-1">No pages</p>}
              </Settle>
            )}
          </div>
        ))}
        {pageField(course, null)}
        {addingGroupFor === course.id && nameField(newGroupTitle, setNewGroupTitle, () => handleAddGroup(course), () => setAddingGroupFor(null), 'Topic name...')}
        {!groups.length && addingPage?.courseId !== course.id && addingGroupFor !== course.id && <p className="text-xs text-muted-foreground px-4 py-2">No pages</p>}
      </div>
    );
  };

  return <aside className="w-72 h-full glass-panel border-r flex flex-col border-slate-500">
      <div className="p-4 border-b border-border/50">
        <div className="flex items-center justify-between mb-3">
          <h2 className="font-semibold text-sm text-muted-foreground uppercase tracking-wide">Courses</h2>
          <div className="flex items-center gap-1">
            {accessibleCourses.length > 0 && <button onClick={allExpanded ? collapseAll : expandAll} className="p-1.5 rounded-md hover:bg-muted transition-colors text-muted-foreground" title={allExpanded ? "Collapse All" : "Expand All"}>
                {allExpanded ? <ChevronsDownUp className="h-4 w-4" /> : <ChevronsUpDown className="h-4 w-4" />}
              </button>}
            {hasEditPermission && (
              <>
                <button 
                  onClick={() => setImportDialogOpen(true)} 
                  className="p-1.5 rounded-md hover:bg-muted transition-colors text-muted-foreground"
                  title="Import from PDF/Word"
                >
                  <FileUp className="h-4 w-4" />
                </button>
                <button 
                  onClick={() => setTemplatesDialogOpen(true)} 
                  className="p-1.5 rounded-md hover:bg-muted transition-colors text-muted-foreground"
                  title="Course Templates"
                >
                  <LayoutTemplate className="h-4 w-4" />
                </button>
                <button onClick={() => setIsAddingCourse(true)} className="p-1.5 rounded-md hover:bg-muted transition-colors text-primary" title="Create Course">
                  <Plus className="h-4 w-4" />
                </button>
              </>
            )}
          </div>
        </div>
        
        {isAddingCourse && <div className="flex gap-2">
            <input type="text" data-name-field value={newCourseTitle} onChange={e => setNewCourseTitle(e.target.value)} onKeyDown={e => e.key === 'Enter' && handleAddCourse()} placeholder="Course name..." className="flex-1 px-3 py-2 text-sm rounded-md bg-muted border border-border/50 focus:outline-none focus:ring-2 focus:ring-primary/50" autoFocus maxLength={100} />
            <button onClick={handleAddCourse} className="px-3 py-2 rounded-md bg-primary text-primary-foreground text-sm">
              Add
            </button>
          </div>}
      </div>
      
      <PromptDialog
        open={templateCourse !== null}
        title="Template name"
        defaultValue={templateCourse?.title ?? ''}
        onClose={() => setTemplateCourse(null)}
        onSubmit={(name) => {
          const id = templateCourse!.id;
          setTemplateCourse(null);
          saveAsTemplate(id, name)
            .then(() => addToast('Saved as template', 'success'))
            .catch(() => addToast('Failed to save template', 'error'));
        }}
      />
      {/* Import Course Dialog */}
      <ImportCourseDialog
        open={importDialogOpen}
        onOpenChange={setImportDialogOpen}
        onImport={handleImportCourse}
      />
      <CourseTemplatesDialog
        open={templatesDialogOpen}
        onOpenChange={setTemplatesDialogOpen}
      />

      {hasEditPermission && selectedTopics.length > 0 && (
        <div className="border-b border-border/50 bg-primary/5 p-2 space-y-2 text-xs">
          <div className="flex items-center justify-between gap-2">
            <span className="font-medium">{selectedTopics.length} selected</span>
            <button onClick={() => setSelectedTopicIds(new Set())} className="text-muted-foreground hover:text-foreground">Clear</button>
          </div>
          <div className="grid grid-cols-2 gap-1">
            {!older && <button onClick={() => applyBulkTopicUpdate({ podcast_mode: true, podcast_regular_enabled: true, podcast_canvas_enabled: true } as any, 'Podcast on')} className="rounded bg-muted px-2 py-1.5 hover:bg-muted/80">Podcast on</button>}
            {older && <><button onClick={() => applyBulkTopicUpdate({ podcast_mode: true, podcast_regular_enabled: true, podcast_canvas_enabled: false } as any, 'Regular podcast')} className="rounded bg-muted px-2 py-1.5 hover:bg-muted/80">Regular</button>
            <button onClick={() => applyBulkTopicUpdate({ podcast_mode: true, podcast_regular_enabled: false, podcast_canvas_enabled: true } as any, 'Canvas podcast')} className="rounded bg-muted px-2 py-1.5 hover:bg-muted/80">Canvas</button>
            <button onClick={() => applyBulkTopicUpdate({ podcast_mode: true, podcast_regular_enabled: true, podcast_canvas_enabled: true } as any, 'Regular + Canvas podcast')} className="rounded bg-muted px-2 py-1.5 hover:bg-muted/80">Both</button></>}
            <button onClick={() => applyBulkTopicUpdate({ podcast_mode: false, podcast_regular_enabled: false, podcast_canvas_enabled: false } as any, 'Podcast off')} className="rounded bg-muted px-2 py-1.5 hover:bg-muted/80">{older ? 'Off' : 'Podcast off'}</button>
            <button onClick={() => applyBulkTopicUpdate({ status: 'published' } as any, 'Published')} className="rounded bg-muted px-2 py-1.5 hover:bg-muted/80">Publish</button>
            <button onClick={() => applyBulkTopicUpdate({ status: 'draft' } as any, 'Draft')} className="rounded bg-muted px-2 py-1.5 hover:bg-muted/80">Draft</button>
          </div>
        </div>
      )}

      <div data-keep-place="courses" className="flex-1 overflow-y-auto scrollbar-thin p-2">
        {accessibleCourses.length === 0 ? <div className="text-center text-muted-foreground text-sm py-8 px-4">
            <BookOpen className="h-8 w-8 mx-auto mb-3 opacity-50" />
            <p>No courses available</p>
            {hasEditPermission ? <p className="text-xs mt-1">Click + to create your first course</p> : <p className="text-xs mt-1">Contact administrator for access</p>}
          </div> : <Settle className="space-y-1">
            {accessibleCourses.map(course => <div key={course.id} draggable={canEditCourse(course)} onDragStart={() => handleCourseDragStart(course)} onDragOver={e => e.preventDefault()} onDrop={() => handleCourseDrop(course)} onDragEnd={() => setDraggedCourse(null)}>
                <div className={cn('tree-item group pl-1 pr-1', selectedCourseId === course.id && !selectedTopicId && 'active', draggedCourse?.id === course.id && 'opacity-50')}>
                  <button onClick={() => toggleExpand(course.id)} className="p-0.5 hover:bg-muted/50 rounded">
                    {expandedCourses.has(course.id) ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
                  </button>
                  <RowIcon icon={BookOpen} grip={canEditCourse(course)} className="text-primary" />

                  {editingCourseId === course.id ? <div className="flex-1 flex gap-1">
                      <input type="text" data-name-field onFocus={e => e.target.select()} value={editingTitle} onChange={e => setEditingTitle(e.target.value)} onKeyDown={e => {
                if (e.key === 'Enter') handleRenameCourse(course.id);
                if (e.key === 'Escape') setEditingCourseId(null);
              }} className="flex-1 px-1 py-0.5 text-sm bg-muted rounded border border-border focus:outline-none" autoFocus maxLength={100} />
                      <button onClick={() => handleRenameCourse(course.id)} className="p-0.5">
                        <Check className="h-3 w-3 text-success" />
                      </button>
                      <button onClick={() => setEditingCourseId(null)} className="p-0.5">
                        <X className="h-3 w-3 text-destructive" />
                      </button>
                    </div> : <span className="flex-1 truncate cursor-pointer" title={course.title} onClick={() => {
              setSelectedCourseId(course.id);
              setSelectedTopicId(null);
            }}>
                      {course.title}
                    </span>}
                  {courseReadOnlyReason(course) && (
                    <span
                      className="text-[11px] px-1.5 py-0.5 rounded bg-muted text-muted-foreground border border-border/50 flex-shrink-0"
                      title={courseReadOnlyReason(course) ?? undefined}
                      data-testid="read-only-reason"
                    >
                      Read-only
                    </span>
                  )}

                  {canEditCourse(course) && !editingCourseId && (
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <button onClick={e => e.stopPropagation()} className="opacity-0 group-hover:opacity-100 p-1 hover:bg-muted rounded transition-opacity flex-shrink-0" title="Actions">
                          <MoreVertical className="h-4 w-4" />
                        </button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end" className="w-48" onCloseAutoFocus={keepField}>
                        <DropdownMenuItem onClick={() => { setEditingCourseId(course.id); setEditingTitle(course.title); }}>
                          <Edit2 className="h-4 w-4 mr-2" /> Rename
                        </DropdownMenuItem>
                        <DropdownMenuItem onClick={() => handleDuplicateCourse(course.id)}>
                          <Copy className="h-4 w-4 mr-2" /> Duplicate
                        </DropdownMenuItem>
                        <DropdownMenuItem onClick={() => startAddingPage(course.id, null)}>
                          <FilePlus2 className="h-4 w-4 mr-2" /> Add page
                        </DropdownMenuItem>
                        <DropdownMenuItem onClick={() => { setNewGroupTitle(''); setAddingGroupFor(course.id); setExpandedCourses(prev => new Set([...prev, course.id])); }}>
                          <Globe2 className="h-4 w-4 mr-2" /> Add topic heading
                        </DropdownMenuItem>
                        <DropdownMenuItem onClick={() => selectAllCourseTopics(course)}>
                          <Check className="h-4 w-4 mr-2" /> Select all pages
                        </DropdownMenuItem>
                        <DropdownMenuItem onClick={() => setTidyId(course.id)}>
                          <Wand2 className="h-4 w-4 mr-2" /> Tidy pages…
                        </DropdownMenuItem>
                        <DropdownMenuSeparator />
                        {!older && <DropdownMenuItem onClick={() => applyCoursePodcastMode(course, { podcast_mode: true, podcast_regular_enabled: true, podcast_canvas_enabled: true } as any, 'Podcast on')}>
                          Podcast on for all
                        </DropdownMenuItem>}
                        {older && <><DropdownMenuItem onClick={() => applyCoursePodcastMode(course, { podcast_mode: true, podcast_regular_enabled: true, podcast_canvas_enabled: false } as any, 'Regular podcast')}>
                          Regular podcast for all
                        </DropdownMenuItem>
                        <DropdownMenuItem onClick={() => applyCoursePodcastMode(course, { podcast_mode: true, podcast_regular_enabled: false, podcast_canvas_enabled: true } as any, 'Canvas podcast')}>
                          Canvas podcast for all
                        </DropdownMenuItem>
                        <DropdownMenuItem onClick={() => applyCoursePodcastMode(course, { podcast_mode: true, podcast_regular_enabled: true, podcast_canvas_enabled: true } as any, 'Regular + Canvas podcast')}>
                          Regular + Canvas for all
                        </DropdownMenuItem></>}
                        <DropdownMenuItem onClick={() => applyCoursePodcastMode(course, { podcast_mode: false, podcast_regular_enabled: false, podcast_canvas_enabled: false } as any, 'Podcast off')}>
                          Podcast off for all
                        </DropdownMenuItem>
                         <DropdownMenuItem onClick={() => setLangCourse(course)}>
                           <Languages className="h-4 w-4 mr-2" /> Prepare languages
                         </DropdownMenuItem>
                         <DropdownMenuItem onClick={() => setTemplateCourse(course)}>
                          <Save className="h-4 w-4 mr-2" /> Save as Template
                        </DropdownMenuItem>
                        <DropdownMenuItem onClick={() => { navigator.clipboard.writeText(course.id); addToast('Course ID copied', 'success'); }}>
                          <Clipboard className="h-4 w-4 mr-2" /> Copy ID
                        </DropdownMenuItem>
                        <DropdownMenuSeparator />
                        <DropdownMenuItem onClick={(e) => { e.stopPropagation(); setPendingDelete({ type: 'course', id: course.id, course }); }} className="text-destructive focus:text-destructive">
                          <Trash2 className="h-4 w-4 mr-2" /> Delete
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  )}
                </div>

                {expandedCourses.has(course.id) && renderPages(course)}
              </div>)}
          </Settle>}
      </div>

      {/* Move/Copy Topic Dialog */}
      <MoveTopicDialog open={moveDialogOpen} onOpenChange={setMoveDialogOpen} topic={topicToMove} sourceCourse={sourceCourseForMove} courses={courses} onMove={handleMoveTopic} onCopy={handleCopyTopic} />
      {tidyCourse && <TidyPagesDialog key={tidyCourse.id} course={tidyCourse} onClose={() => setTidyId(null)} />}
      {langCourse && (
        <CourseLanguagesDialog
          open={!!langCourse}
          onOpenChange={(o) => { if (!o) setLangCourse(null); }}
          courseTitle={langCourse.title}
          topics={langCourse.topics ?? []}
          onOpenTopic={(tid) => {
            setSelectedCourseId(langCourse.id);
            setSelectedTopicId(tid);
            onTopicSelect?.();
          }}
        />
      )}
    </aside>;
}