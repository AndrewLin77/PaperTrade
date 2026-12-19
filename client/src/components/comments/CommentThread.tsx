// CommentThread — a top-level comment, its replies indented beneath it (oldest first), and the reply box.
import { useState } from 'react';
import type { CommentThreadView, CommentView } from '@papertrade/shared';
import type { CommentTargetRef } from '../../api/commentsApi';
import CommentItem from './CommentItem';
import ReplyBox from './ReplyBox';

interface Props {
  thread: CommentThreadView;
  target: CommentTargetRef;
  onChanged(thread: CommentThreadView): void;
  /** How many comments went (1 + its replies, or 1 for a reply), and whether the whole thread did. */
  onDeleted(gone: number, whole: boolean): void;
}

export default function CommentThread({ thread, target, onChanged, onDeleted }: Props) {
  const [replying, setReplying] = useState(false);
  const setReply = (reply: CommentView) =>
    onChanged({ ...thread, replies: thread.replies.map((r) => (r.id === reply.id ? reply : r)) });

  return (
    <li className="comment-thread">
      <CommentItem
        comment={thread}
        replyCount={thread.replies.length}
        onReply={() => setReplying((r) => !r)}
        onChanged={(c) => onChanged({ ...thread, ...c })}
        onDeleted={() => onDeleted(1 + thread.replies.length, true)}
      />
      {(thread.replies.length > 0 || replying) && (
        <ul className="comment-replies">
          {thread.replies.map((r) => (
            <li key={r.id}>
              <CommentItem
                comment={r}
                replyCount={null}
                onChanged={setReply}
                onDeleted={() => {
                  onChanged({ ...thread, replies: thread.replies.filter((x) => x.id !== r.id) });
                  onDeleted(1, false);
                }}
              />
            </li>
          ))}
          {replying && (
            <li>
              <ReplyBox
                target={target}
                parentId={thread.id}
                onCancel={() => setReplying(false)}
                onReplied={(reply) => {
                  setReplying(false);
                  onChanged({ ...thread, replies: [...thread.replies, reply] });
                }}
              />
            </li>
          )}
        </ul>
      )}
    </li>
  );
}
