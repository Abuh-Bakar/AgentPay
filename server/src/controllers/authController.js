import User from '../models/User.js';
import jwt from 'jsonwebtoken';
import bcrypt from 'bcryptjs';
import { env } from '../config/env.js';
import { asyncHandler, AppError } from '../utils/errors.js';
import { sanitizeString, isValidStellarPublicKey } from '../utils/validators.js';

const generateToken = (id) => jwt.sign({ id }, env.jwtSecret, { expiresIn: env.jwtExpiresIn });

const authResponse = (user) => ({
  _id: user._id,
  name: user.name,
  email: user.email,
  stellarPublicKey: user.stellarPublicKey || '',
  token: generateToken(user._id)
});

export const registerUser = asyncHandler(async (req, res) => {
  const name = sanitizeString(req.body.name, 100);
  const email = sanitizeString(req.body.email, 160).toLowerCase();
  const password = req.body.password;
  const stellarPublicKey = sanitizeString(req.body.stellarPublicKey || '', 60);

  if (name.length < 2) throw new AppError('Name must be at least 2 characters.', 400, 'VALIDATION_ERROR');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new AppError('Please provide a valid email address.', 400, 'VALIDATION_ERROR');
  }
  if (typeof password !== 'string' || password.length < 8) {
    throw new AppError('Password must be at least 8 characters.', 400, 'VALIDATION_ERROR');
  }
  if (stellarPublicKey && !isValidStellarPublicKey(stellarPublicKey)) {
    throw new AppError('Stellar public key is not a valid testnet account address.', 400, 'VALIDATION_ERROR');
  }

  const userExists = await User.findOne({ email });
  if (userExists) throw new AppError('An account with this email already exists.', 409, 'EMAIL_IN_USE');

  const user = await User.create({
    name,
    email,
    passwordHash: password,
    stellarPublicKey
  });

  res.status(201).json(authResponse(user));
});

export const loginUser = asyncHandler(async (req, res) => {
  const email = sanitizeString(req.body.email, 160).toLowerCase();
  const password = req.body.password;

  if (!email || !password) {
    throw new AppError('Email and password are required.', 400, 'VALIDATION_ERROR');
  }

  const user = await User.findOne({ email });
  if (!user || !(await bcrypt.compare(String(password), user.passwordHash))) {
    throw new AppError('Invalid email or password.', 401, 'INVALID_CREDENTIALS');
  }

  res.json(authResponse(user));
});

export const getMe = asyncHandler(async (req, res) => {
  const user = await User.findById(req.user.id);
  if (!user) throw new AppError('User not found.', 404, 'NOT_FOUND');
  res.json(user);
});

export const updateProfile = asyncHandler(async (req, res) => {
  const user = await User.findById(req.user.id);
  if (!user) throw new AppError('User not found.', 404, 'NOT_FOUND');

  if (req.body.name !== undefined) {
    const name = sanitizeString(req.body.name, 100);
    if (name.length < 2) throw new AppError('Name must be at least 2 characters.', 400, 'VALIDATION_ERROR');
    user.name = name;
  }
  if (req.body.stellarPublicKey !== undefined) {
    const key = sanitizeString(req.body.stellarPublicKey || '', 60);
    if (key && !isValidStellarPublicKey(key)) {
      throw new AppError('Stellar public key is not valid.', 400, 'VALIDATION_ERROR');
    }
    user.stellarPublicKey = key;
  }

  await user.save();
  res.json(user);
});
