/** An error whose message is written for the person using the app. Anything else is shown as a generic failure. */
export class UserError extends Error {}

export class NotFoundError extends UserError {
  constructor(what = "That record") {
    super(`${what} wasn't found. It may have been removed.`);
  }
}
