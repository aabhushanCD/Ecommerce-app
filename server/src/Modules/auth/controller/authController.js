import bcrypt from "bcrypt";
import jwt from "jsonwebtoken";
import { uploadMedia } from "../../../Shared/Utils/cloudinary.js";
import nodemailer from "nodemailer";
import dotenv from "dotenv";
import User from "../../user/model/user.model.js";

dotenv.config({ path: ".env" });
// signUp
export const Register = async (req, res) => {
  try {
    const { name, email, password } = req.body;

    if (!name || !email || !password) {
      return res
        .status(400)
        .json({ success: false, message: "Please Provide All Fields" });
    }
    if (password.length < 8) {
      return res.status(400).json({
        success: false,
        message: "Password must be greater than 8",
      });
    }
    const existed = await User.findOne({ email });
    if (existed) {
      return res
        .status(400)
        .json({ success: false, message: "User Already Existed" });
    }
    const hashedPass = await bcrypt.hash(password, 10);
    await User.create({
      name,
      email,
      password: hashedPass,
    });
    return res
      .status(201)
      .json({ success: true, message: "Successfully Created Account" });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: "Something went wrong couldn't  | serverside Error",
    });
  }
};
// Login
export const Login = async (req, res) => {
  try {
    const { email, password } = req.body;
    if (!email || !password) {
      return res
        .status(400)
        .json({ success: false, message: "Required All Fields" });
    }
    const user = await User.findOne({ email });
    if (!user) {
      return res
        .status(400)
        .json({ success: false, message: "user not found" });
    }
    const isMatch = await bcrypt.compare(password, user.password);
    if (!isMatch) {
      return res.status(400).json({ success: false, message: "Try Again!" });
    }

    const accessToken = jwt.sign(
      { userId: user._id, role: user.role },
      process.env.JWT_SECRET,
      {
        expiresIn: "1d",
      },
    );
    res.cookie("accessToken", accessToken, {
      httpOnly: true,
      secure: false,
      sameSite: "lax",
      maxAge: 24 * 60 * 60 * 1000,
    });

    const safeUser = user.toObject();
    delete safeUser.password;
    return res.status(200).json({
      success: true,
      message: "Successfully login!",
      user: safeUser,
    });
  } catch (error) {
    console.log("Login error", error.message);
    return res
      .status(500)
      .json({ success: false, message: "Internal server error login" });
  }
};
// Logout
export const LogOut = async (req, res) => {
  try {
    const userId = req.userId;
    const user = await User.findById(userId).select("-password");
    if (!user) {
      return res
        .status(400)
        .json({ success: false, message: "User doesn't exist" });
    }
    res.cookie("accessToken", "", {
      httpOnly: true,
      sameSite: "strict",
      maxAge: 0,
    });
    return res
      .status(200)
      .json({ success: true, message: "Logout Successfully!" });
  } catch (error) {
    console.error("Something went wrong", error.message);
    return res
      .status(500)
      .json({ success: false, message: "Internal server error logout" });
  }
};

// update user Profile name  and profile picture
export const profileUpdate = async (req, res) => {
  try {
    const userId = req.userId;
    const file = req.file?.path;
    const { name } = req.body;

    if (!userId) {
      return res.status(404).json({ message: "UnAuthorized", success: false });
    }
    if (!file && !name) {
      return res
        .status(400)
        .json({ success: false, message: "Nothing changed" });
    }
    const user = await User.findById(userId).select("-password");
    if (!user) {
      return res
        .status(404)
        .json({ success: false, message: "User not found" });
    }

    if (file) {
      try {
        const cloudinaryResult = await uploadMedia(file);
        if (!cloudinaryResult || !cloudinaryResult.secure_url) {
          return res
            .status(500)
            .json({ success: false, message: "Image upload failed" });
        }
        user.imageUrl = cloudinaryResult.secure_url;
      } catch (error) {
        console.error("error while uploading to cloudinary", error.message);
      }
    }

    if (name) user.name = name.trim();

    await user.save({ validateBeforeSave: false });

    return res.status(200).json({
      success: true,
      message: "Profile Update Successfully",
      user,
    });
  } catch (error) {
    console.log("Something went wrong", error.message);
    return res
      .status(500)
      .json({ success: false, message: "Server error while updating profile" });
  }
};

// Check auth
export const authUser = async (req, res) => {
  try {
    const user = await User.findById(req.userId).select("-password");

    if (!user) {
      return res
        .status(404)
        .json({ success: false, message: "User not found" });
    }

    return res.status(200).json({
      success: true,
      user,
      message: "Authorized User",
    });
  } catch (error) {
    console.error("AuthUser error:", error.message);
    return res
      .status(500)
      .json({ success: false, message: "Internal server error" });
  }
};

// get all Users not me
export const getAllUsers = async (req, res) => {
  try {
    const userId = req.userId;
    const users = await User.find({
      _id: { $ne: userId },
    }).select("-password");
    return res.status(200).json({ success: true, users });
  } catch (error) {
    console.error("Something went wrong!", error.message);
    return res
      .status(500)
      .json({ success: false, message: "Server Error! to get users" });
  }
};

// send mail for forget password link sends

export const sendPassResetMail = async (req, res) => {
  try {
    const { email } = req.body;

    const user = await User.findOne({ email });
    if (!user) {
      return res
        .status(404)
        .json({ message: "Provide a valid Mail", success: false });
    }

    const token = jwt.sign({ userId: user._id }, process.env.JWT_SECRET, {
      expiresIn: "15m",
    });
    const testAccount = await nodemailer.createTestAccount();

    const transporter = nodemailer.createTransport({
      host: "smtp.ethereal.email",
      port: 587,
      secure: false,
      auth: {
        user: testAccount.user,
        pass: testAccount.pass,
      },
    });

    // Wrap in an async IIFE so we can use await.

    const info = await transporter.sendMail({
      from: '"Hell`O", <Hell`O.California@gmail.com>',
      to: user.email,
      subject: "Forget Password",
      text: `Click To Change Password`, // plain‑text body
      html: `<a href='${process.env.CLIENT_URL_1}/reset/${user._id}/${token}'>Click Here</b>`, // HTML body
    });
    console.log("Message sent:", info.messageId);
    console.log("Preview URL:", nodemailer.getTestMessageUrl(info));

    return res
      .status(200)
      .json({ message: "Successfully Send Reset Link", success: true });
  } catch (error) {
    console.error("Server Error While Sending Reset Link", error.message);
    return res.status(500).json({
      message: "Server Error While Sending Reset Link",
      success: false,
    });
  }
};

export const resetPass = async (req, res) => {
  try {
    const { id, token } = req.params;
    const { newPass } = req.body;

    let decode;
    try {
      decode = jwt.verify(token, process.env.JWT_SECRET);
    } catch (err) {
      return res
        .status(400)
        .json({ message: "Invalid or expired token", success: false });
    }
    // Check if token matches the same user
    if (decode.userId !== id) {
      return res
        .status(403)
        .json({ message: "UnAuthorized request", success: false });
    }
    const user = await User.findById(id);

    if (!user) {
      return res
        .status(404)
        .json({ message: "User not found", success: false });
    }
    const hashedPass = await bcrypt.hash(newPass, 10);

    user.password = hashedPass;
    user.validateBeforeSave = false;

    await user.save();

    return res.status(200).json({
      message: "Password reset successful. You can now log in.",
      success: true,
    });
  } catch (error) {
    console.error("Something went wrong!", error.message);

    return res.status(500).json({
      message: "Internal Server Error",
      success: false,
    });
  }
};

// change role
export const changeToSeller = async (req, res) => {
  try {
    const userId = req.userId;
    const { role } = req.body;
    const document = req.file;
    const user = await User.findById(userId).select("-password");
    if (!user) {
      return res.status(404).json({ message: "unAuthorized", success: false });
    }
    if (!role || !document) {
      return res.status(404).json({
        message: "Please Select role and Upload Your Document",
        success: false,
      });
    }
    if (!role) {
      return res
        .status(400)
        .json({ message: "please Select role", success: false });
    }
    if (document) {
      const cloudinaryResult = await uploadMedia(document.path);
      if (!cloudinaryResult || !cloudinaryResult.secure_url) {
        return res
          .status(500)
          .json({ success: false, message: "Image upload failed" });
      }
      user.document.pan = cloudinaryResult.secure_url;
    }

    await user.save({ validateBeforeSave: false });
    return res.status(200).json({
      user,
      success: false,
      message: "Successfully Send Request to Change Role",
    });
  } catch (error) {
    console.error(
      "Something went wrong while changing role to seller ",
      error.message,
    );
    return res.status(500).json({
      message: "Server Error, change To Seller error ",
      success: false,
    });
  }
};

export const googleLoginToken = async (req, res) => {
  console.log(req.user._id);
  console.log(req.user.role);
  console.log(req.user);
  try {
    const accessToken = jwt.sign(
      { userId: req.user._id, role: req.user.role },
      process.env.JWT_SECRET,
      {
        expiresIn: "1d",
      },
    );
    console.log(accessToken);
    res.cookie("accessToken", accessToken, {
      httpOnly: true,
      secure: false,
      sameSite: "lax",
      maxAge: 24 * 60 * 60 * 1000,
    });
    const redirectUrl = process.env.CLIENT_URL_1 || "http://localhost:5173";
    res.redirect(`${redirectUrl}`);
  } catch (error) {
    console.error(
      "something went wrong while generating token googleLoginToken controller",
      error.message,
    );
    return res.status(500).json({
      success: false,
      message: "Internal Server Error, ",
      error: error.message,
    });
  }
};
