import bcrypt from "bcrypt";

import User from "../model/user.model.ts";
import { CreateUserDTO } from "../schema/createUser.schema.js";
import { email } from "zod";

export const createUser = async ({ name, email, password }: CreateUserDTO) => {
  const existedUser = await User.findOne({ email });
  if (existedUser) {
    throw new Error("User already exists");
  }
  const hashedPassword = bcrypt.hash(password, 10);
  return User.create({
    name,
    email,
    password: hashedPassword,
  });
};

export const getUserByEmail = async (
  email: string,
): Promise<InstanceType<typeof User> | null> => {
  return User.findOne({ email });
};

export const deleteUserById = async (id: string) => {
  return User.findByIdAndDelete(id);
};

export const updateUserById = async (id, email, name, email, password) => {

  const user = User.findByIdAndUpdate(id);
  
};
