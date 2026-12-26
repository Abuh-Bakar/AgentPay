import Service from '../models/Service.js';
import { asyncHandler, AppError } from '../utils/errors.js';
import { validateServiceEndpoint } from '../utils/urlSafety.js';
import { isValidObjectId, sanitizeString, parsePositiveNumber } from '../utils/validators.js';

const allowedCategories = ['weather', 'research', 'currency', 'summarization', 'analysis', 'data', 'other'];

export const getServices = asyncHandler(async (req, res) => {
  const { category, activeOnly } = req.query;
  const filter = {};
  if (activeOnly === 'true') filter.active = true;
  if (category) filter.category = category;
  const services = await Service.find(filter).sort({ createdAt: -1 });
  res.json(services);
});

export const getService = asyncHandler(async (req, res) => {
  if (!isValidObjectId(req.params.id)) {
    throw new AppError('Invalid service ID.', 400, 'INVALID_ID');
  }
  const service = await Service.findById(req.params.id);
  if (!service) throw new AppError('Service not found.', 404, 'NOT_FOUND');
  res.json(service);
});

export const createService = asyncHandler(async (req, res) => {
  const { name, description, category, endpoint, price, currency, providerName, providerAddress, isBuiltInX402, tags } = req.body;

  if (!name || !name.trim()) throw new AppError('Service name is required.', 400, 'VALIDATION_ERROR');
  if (!description || !description.trim()) throw new AppError('Service description is required.', 400, 'VALIDATION_ERROR');
  if (!endpoint || !endpoint.trim()) throw new AppError('Service endpoint is required.', 400, 'VALIDATION_ERROR');
  if (!providerAddress || !providerAddress.trim()) throw new AppError('Provider address is required.', 400, 'VALIDATION_ERROR');

  const { type, url } = await validateServiceEndpoint(endpoint.trim(), { allowInternalX402: true });

  const service = await Service.create({
    createdBy: req.user.id,
    name: sanitizeString(name, 120),
    slug: sanitizeString(name, 120).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 120) || 'service',
    description: sanitizeString(description, 800),
    category: allowedCategories.includes(category) ? category : 'other',
    endpoint: url,
    price: parsePositiveNumber(price, 'Price'),
    currency: currency === 'XLM' ? 'XLM' : 'USDC',
    providerName: sanitizeString(providerName, 100) || 'AgentPay Service Provider',
    providerAddress: sanitizeString(providerAddress, 255),
    isBuiltInX402: isBuiltInX402 === true || type === 'internal',
    method: (req.body.method || 'GET').toUpperCase() === 'POST' ? 'POST' : 'GET',
    tags: Array.isArray(tags) ? tags.map((t) => sanitizeString(t, 50).toLowerCase()).filter(Boolean) : [],
    active: true
  });

  res.status(201).json(service);
});

export const updateService = asyncHandler(async (req, res) => {
  if (!isValidObjectId(req.params.id)) {
    throw new AppError('Invalid service ID.', 400, 'INVALID_ID');
  }
  const service = await Service.findById(req.params.id);
  if (!service) throw new AppError('Service not found.', 404, 'NOT_FOUND');
  if (service.createdBy && service.createdBy.toString() !== req.user.id) {
    throw new AppError('Not authorized to update this service.', 403, 'UNAUTHORIZED');
  }

  const { name, description, category, endpoint, price, currency, providerName, providerAddress, isBuiltInX402, tags, active } = req.body;

  if (name !== undefined && name.trim()) service.name = sanitizeString(name, 120);
  if (description !== undefined && description.trim()) service.description = sanitizeString(description, 800);
  if (category !== undefined && allowedCategories.includes(category)) service.category = category;
  if (endpoint !== undefined && endpoint.trim()) {
    const { type, url } = await validateServiceEndpoint(endpoint.trim(), { allowInternalX402: true });
    service.endpoint = url;
    if (type === 'internal') service.isBuiltInX402 = true;
  }
  if (price !== undefined) service.price = parsePositiveNumber(price, 'Price');
  if (currency !== undefined) service.currency = currency === 'XLM' ? 'XLM' : 'USDC';
  if (providerName !== undefined) service.providerName = sanitizeString(providerName, 100);
  if (providerAddress !== undefined && providerAddress.trim()) service.providerAddress = sanitizeString(providerAddress, 255);
  if (isBuiltInX402 !== undefined) service.isBuiltInX402 = isBuiltInX402;
  if (active !== undefined) service.active = active;
  if (tags !== undefined && Array.isArray(tags)) {
    service.tags = tags.map((t) => sanitizeString(t, 50).toLowerCase()).filter(Boolean);
  }

  await service.save();
  res.json(service);
});

export const deleteService = asyncHandler(async (req, res) => {
  if (!isValidObjectId(req.params.id)) {
    throw new AppError('Invalid service ID.', 400, 'INVALID_ID');
  }
  const service = await Service.findOneAndDelete({ _id: req.params.id, createdBy: req.user.id });
  if (!service) throw new AppError('Service not found.', 404, 'NOT_FOUND');
  res.json({ message: 'Service deleted successfully.' });
});
