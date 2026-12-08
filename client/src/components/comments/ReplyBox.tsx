// ReplyBox
import { useState } from 'react';
import { commentsApi } from '../../api/commentsApi';

interface Props {
  targetType: 'stock' | 'list';
  targetId: string | number;
  parentId: number; // Required for a reply
  onSuccess: () => void;
  onCancel: () => void;
}

export default function ReplyBox({ targetType, targetId, parentId, onSuccess, onCancel }: Props) {
  const [body, setBody] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!body.trim()) return;

    setIsSubmitting(true);
    setError('');
    
    try {
      await commentsApi.reply(targetType, targetId, parentId, body);
      setBody('');
      onSuccess();
    } catch (err: any) {
      setError(err.message || 'Failed to post reply');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} style={{ marginTop: '1rem', marginBottom: '1rem' }}>
      <textarea
        value={body}
        onChange={(e) => setBody(e.target.value)}
        placeholder="Write a reply..."
        rows={2}
        required
        style={{ width: '100%', padding: '0.5rem', borderRadius: '4px', border: '1px solid #ccc' }}
      />
      {error && <div style={{ color: 'red', fontSize: '0.85rem', marginTop: '0.25rem' }}>{error}</div>}
      
      <div style={{ marginTop: '0.5rem', display: 'flex', gap: '0.5rem' }}>
        <button type="submit" disabled={isSubmitting || !body.trim()}>
          {isSubmitting ? 'Replying...' : 'Post Reply'}
        </button>
        <button type="button" onClick={onCancel}>
          Cancel
        </button>
      </div>
    </form>
  );
}