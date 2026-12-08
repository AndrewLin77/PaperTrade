// CommentComposer
import { useState } from 'react';
import { commentsApi } from '../../api/commentsApi';

interface Props {
  targetType: 'stock' | 'list';
  targetId: string | number;
  parentId?: number;
  onSuccess?: () => void;
  onCancel?: () => void;
}

export default function CommentComposer({ targetType, targetId, parentId, onSuccess, onCancel }: Props) {
  const [body, setBody] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!body.trim()) return;

    setIsSubmitting(true);
    setError('');
    
    try {
      if (parentId) {
        await commentsApi.reply(targetType, targetId, parentId, body);
      } else {
        await commentsApi.post(targetType, targetId, body);
      }
      setBody('');
      if (onSuccess) onSuccess();
    } catch (err: any) {
      setError(err.message || 'Failed to post comment');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="comment-composer" style={{ marginBottom: '1.5rem' }}>
      <textarea
        value={body}
        onChange={(e) => setBody(e.target.value)}
        placeholder="Write a comment..."
        rows={3}
        required
        style={{ width: '100%', padding: '0.5rem' }}
      />
      {error && <div className="error-text" style={{ color: 'red' }}>{error}</div>}
      <div className="actions" style={{ marginTop: '0.5rem' }}>
        <button type="submit" disabled={isSubmitting || !body.trim()}>
          {isSubmitting ? 'Posting...' : parentId ? 'Reply' : 'Post Comment'}
        </button>
        {onCancel && <button type="button" onClick={onCancel} style={{ marginLeft: '0.5rem' }}>Cancel</button>}
      </div>
    </form>
  );
}