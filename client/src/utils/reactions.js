const sameUser = (a, b) => String(a) === String(b);

export const hasReacted = (reaction, userId) => reaction.userIds.some((id) => sameUser(id, userId));

export const fromApi = (reactions = []) => reactions.map(({ emoji, user_ids }) => ({ emoji, userIds: user_ids }));

export const toApi = (reactions = []) => reactions.map(({ emoji, userIds }) => ({ emoji, user_ids: userIds }));

export const setReaction = (reactions = [], emoji, userId, reacted) => {
  const current = reactions.find((item) => item.emoji === emoji);

  if (Boolean(current && hasReacted(current, userId)) === reacted) return reactions;
  if (!current) return [...reactions, { emoji, userIds: [userId] }];

  const userIds = reacted ? [...current.userIds, userId] : current.userIds.filter((id) => !sameUser(id, userId));

  if (userIds.length === 0) return reactions.filter((item) => item.emoji !== emoji);

  return reactions.map((item) => (item.emoji === emoji ? { ...item, userIds } : item));
};

export const toggleReaction = (reactions = [], emoji, userId) => {
  const current = reactions.find((item) => item.emoji === emoji);

  return setReaction(reactions, emoji, userId, !(current && hasReacted(current, userId)));
};
