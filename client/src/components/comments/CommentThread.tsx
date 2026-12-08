// CommentThread
import { useState } from 'react';
import type { CommentData } from '../../api/commentsApi';
import CommentItem from './CommentItem';
import ReplyBox from './ReplyBox';

interface Props {
  comment: CommentData;
  replies: CommentData[];
  targetType: 'stock' | 'list';
  targetId: string | number;
  onUpdate: () => void;
}

export default function CommentThread({ comment, replies, targetType, targetId, onUpdate }: Props) {
  const [isReplying, setIsReplying] = useState(false);

  return (
    <div className="comment-thread" style={{ marginBottom: '2rem' }}>
      
      {/* The parent comment */}
      <CommentItem 
        comment={comment} 
        onUpdate={onUpdate} 
        onReplyClick={() => setIsReplying(!isReplying)} 
      />
      
      {/* Conditionally render the ReplyBox */}
      {isReplying && (
        <div style={{ marginLeft: '2rem', marginTop: '1rem' }}>
          <ReplyBox 
            targetType={targetType}
            targetId={targetId}
            parentId={comment.id}
            onSuccess={() => {
              setIsReplying(false);
              onUpdate();
            }}
            onCancel={() => setIsReplying(false)}
          />
        </div>
      )}

      {/* Render the replies */}
      {replies.length > 0 && (
        <div className="comment-replies" style={{ marginLeft: '2rem', marginTop: '1rem', borderLeft: '2px solid #eee', paddingLeft: '1rem' }}>
          {replies.map(reply => (
            <CommentItem 
              key={reply.id} 
              comment={reply} 
              onUpdate={onUpdate} 
            />
          ))}
        </div>
      )}
    </div>
  );
}