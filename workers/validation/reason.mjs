export const normalizedReason = (body) => {
  if (
    typeof body.reason === "string" &&
    body.reason.trim().length >= 5 &&
    body.reason.length <= 500 &&
    !/[\u0000-\u001f\u007f]/.test(body.reason)
  ) {
    return body.reason.trim();
  }
  return null;
};
