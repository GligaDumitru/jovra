import mongoose from "mongoose";

// Node can't see `models` among mongoose's CommonJS exports, though bundlers
// can. register.mjs points the app's own imports here.
export const { Schema, model, models } = mongoose;
export default mongoose;
