import { useCallback } from 'react';
import { useToastContext } from '@/hooks/useToast.tsx';
import { useMedia } from '@/hooks/useMedia';

interface Named { id: string; title: string }

/** Save a drawing made while presenting to the library, linked to its slide. Resolves true once saved. */
export function useSaveDrawing() {
  const { addToast } = useToastContext();
  const { uploadMediaBlob, bulkAddTags, linkMediaToTopic } = useMedia();
  return useCallback(async (blob: Blob, tags: string[], topic?: Named | null, course?: Named | null): Promise<boolean> => {
    try {
      const filename = `drawing-${topic?.title?.replace(/[^a-z0-9]/gi, '-').toLowerCase() || 'canvas'}-${Date.now()}`;
      const result = await uploadMediaBlob(blob, filename); // linked once, below
      if (!result.ok) {
        addToast((result as { ok: false; error: { message: string } }).error.message, 'error');
        return false;
      }
      if (tags.length > 0) await bulkAddTags([result.data.id], tags);
      if (topic && course) await linkMediaToTopic(result.data.id, topic.id, topic.title, course.title);
      addToast(topic ? 'Drawing saved to library and linked to page!' : 'Drawing saved to library!', 'success');
      return true;
    } catch (err) {
      console.error('Save drawing error:', err);
      addToast('Failed to save drawing', 'error');
      return false;
    }
  }, [addToast, uploadMediaBlob, bulkAddTags, linkMediaToTopic]);
}
