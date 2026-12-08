// CommentItem
import { useState } from 'react';
import type { CommentData } from '../../api/commentsApi';
import { commentsApi } from '../../api/commentsApi';
import { useAuth } from '../../state/AuthContext'; 

interface Props {
  comment: CommentData;
  onUpdate: () => void;
  onReplyClick?: () => void;
}

export default function CommentItem({ comment, onUpdate, onReplyClick }: Props) {
  const { user } = useAuth(); 
  
  const [isEditing, setIsEditing] = useState(false);
  const [editBody, setEditBody] = useState(comment.body);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const isOwner = user?.id === comment.author_id;

  const handleEdit = async () => {
    if (!editBody.trim()) return;
    setIsSubmitting(true);
    try {
      await commentsApi.edit(comment.id, editBody);
      setIsEditing(false);
      onUpdate();
    } catch (err) {
      console.error(err);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDelete = async () => {
    // Triggers the "Verify Delete Comment Modal"
    if (!window.confirm('Are you sure you want to delete this comment?')) return;
    
    try {
      await commentsApi.remove(comment.id);
      onUpdate();
    } catch (err) {
      console.error(err);
    }
  };

  const handleLike = async () => {
    try {
      await commentsApi.toggleLike(comment.id);
      onUpdate();
    } catch (err) {
      console.error(err);
    }
  };

  return (
    <div style={{ padding: '1rem', backgroundColor: '#f9f9f9', borderRadius: '8px', marginBottom: '1rem' }}>
      
      <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '0.5rem' }}>
        <div>
          <strong>{comment.username}</strong>
          <span style={{ color: '#666', fontSize: '0.85rem', marginLeft: '0.5rem' }}>
            {new Date(comment.created_at).toLocaleString()}
          </span>
          {comment.edited_at && <span style={{ fontSize: '0.85rem', color: '#999' }}> (edited)</span>}
        </div>
      </div>

      {isEditing ? (
        <div>
          <textarea 
            value={editBody} 
            onChange={(e) => setEditBody(e.target.value)} 
            rows={3} 
            style={{ width: '100%', padding: '0.5rem' }}
          />
          <div style={{ marginTop: '0.5rem' }}>
            <button onClick={handleEdit} disabled={isSubmitting || !editBody.trim()}>
              {isSubmitting ? 'Saving...' : 'Save'}
            </button>
            <button onClick={() => setIsEditing(false)} style={{ marginLeft: '0.5rem' }}>Cancel</button>
          </div>
        </div>
      ) : (
        <div style={{ marginBottom: '0.5rem' }}>
          <p style={{ margin: 0 }}>{comment.body}</p>
        </div>
      )}

      <div style={{ display: 'flex', gap: '1rem', fontSize: '0.9rem', marginTop: '0.5rem' }}>
        <button 
          onClick={handleLike} 
          style={{ background: 'none', border: 'none', cursor: 'pointer', color: comment.user_has_liked ? '#0056b3' : 'gray', padding: 0 }}
        >
          {comment.user_has_liked ? 'Liked' : 'Like'} ({comment.like_count})
        </button>

        {onReplyClick && (
          <button onClick={onReplyClick} style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#0056b3', padding: 0 }}>
            Reply
          </button>
        )}

        {isOwner && (
          <>
            <button onClick={() => setIsEditing(true)} style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#0056b3', padding: 0 }}>
              Edit
            </button>
            <button onClick={handleDelete} style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'red', padding: 0 }}>
              Delete
            </button>
          </>
        )}
      </div>
    </div>
  );
}