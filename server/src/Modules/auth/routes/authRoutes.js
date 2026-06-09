import express from "express";
import passport from "../../../Config/passport.js";
import {
  Login,
  Register,
  LogOut,
  profileUpdate,
  authUser,
  sendPassResetMail,
  resetPass,
  googleLoginToken,
} from "../controller/authController.js";
import upload from "../../../Shared/Middleware/multer.js";
import { verifyToken } from "../../../Shared/Middleware/verifyToken.js";
import { validate } from "../../../Shared/Middleware/validate.middleware.ts";
import { getUserZodSchema } from "../../user/schema/getUser.schema.ts";
import { createUserZodSchema } from "../../user/schema/createUser.schema.ts";

const router = express.Router();

// Google OAuth routes
router.get(
  "/google",
  passport.authenticate("google", { scope: ["profile", "email"] }),
);
router.get(
  "/google/callback",
  passport.authenticate("google", {
    failureRedirect: "/login",
    session: false,
  }),
  googleLoginToken,
);

// Auth routes
router.post("/login", validate(getUserZodSchema), Login);
router.post("/register", validate(createUserZodSchema), Register);
router.post("/logout", verifyToken, LogOut);
router.get("/me", verifyToken, authUser);
router.post("/sendPassResetMail", sendPassResetMail);
router.post("/reset/:id/:token", resetPass);
router.put("/updateProfile", verifyToken, upload.single("file"), profileUpdate);

export default router;
