export const getTaskUser = (event) => {
  const claims = event.requestContext?.authorizer?.claims ?? {};
  const sub =
    claims.sub ??
    event.requestContext?.identity?.cognitoIdentityId ??
    null;
  const fullName =
    claims.name ??
    [claims.given_name, claims.family_name].filter(Boolean).join(" ") ??
    claims["cognito:username"] ??
    null;

  return (
    sub
      ? {
          id: sub,
          name: fullName || claims["cognito:username"] || sub,
        }
      : null
  );
};

export const requireTaskUser = (event) => {
  const userId = getTaskUser(event);
  if (!userId) {
    throw new Error("Task user is missing");
  }
  return userId;
};
