// CommentSection
import { useEffect, useState } from 'react';
import { commentsApi, CommentData } from '../../api/commentsApi';
import CommentComposer from './CommentComposer';
import CommentThread from './CommentThread';

interface Props {
  targetType: 'stock' | 'list';
  targetId: string | number;
}

export default function CommentSection({ targetType, targetId }: Props) {
  const [comments, setComments] = useState<CommentData[]>([]);
  const [loading, setLoading] = useState(true);
  const [sort, setSort] = useState<'newest' | 'most_liked'>('newest');

  const fetchComments = async () => {
    setLoading(true);
    try {
      const data = targetType === 'stock' 
        ? await commentsApi.forStock(targetId.toString(), sort)
        : await commentsApi.forList(targetId as number, sort);
      setComments(data.items);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchComments();
  }, [targetType, targetId, sort]);

  // Separate top-level comments from replies
  const topLevelComments = comments.filter(c => c.parent_id === null);

  return (
    <div className="comment-section">
      <h3>Comments</h3>
      
      <CommentComposer 
        targetType={targetType} 
        targetId={targetId} 
        onSuccess={fetchComments} 
      />

      <div className="sort-controls">
        <button onClick={() => setSort('newest')} disabled={sort === 'newest'}>Newest</button>
        <button onClick={() => setSort('most_liked')} disabled={sort === 'most_liked'}>Most Liked</button>
      </div>

      {loading ? (
        <p>Loading comments...</p>
      ) : topLevelComments.length === 0 ? (
        <p>No comments yet. Be the first!</p>
      ) : (
        <div className="comment-list">
          {topLevelComments.map(thread => (
            <CommentThread 
              key={thread.id} 
              comment={thread} 
              replies={comments.filter(c => c.parent_id === thread.id)}
              targetType={targetType}
              targetId={targetId}
              onUpdate={fetchComments}
            />
          ))}
        </div>
      )}
    </div>
  );
}