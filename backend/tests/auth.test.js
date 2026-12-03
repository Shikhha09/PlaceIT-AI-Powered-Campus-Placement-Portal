
const request = require("supertest");
const mongoose = require("mongoose");
const { app } = require("../server");
const User = require("../models/User");

const TEST_DB =
  process.env.TEST_MONGO_URI ||
  "mongodb://127.0.0.1:27017/campus_placement_test";

jest.setTimeout(20000);

// Connect to test database
beforeAll(async () => {
  await mongoose.connect(TEST_DB);
}, 30000);

// Close database connection after tests
afterAll(async () => {
  if (mongoose.connection.readyState === 1) {
    await mongoose.connection.close();
  }
}, 30000);

// Clear users before every test
beforeEach(async () => {
  await User.deleteMany({});
});

// POST /api/auth/register
describe("POST /api/auth/register", () => {
  it("registers a student successfully", async () => {
    const res = await request(app)
      .post("/api/auth/register")
      .send({
        name: "Test Student",
        email: "student@test.com",
        password: "Password@123",
        role: "student",
        branch: "CSE",
        cgpa: 8.5,
        graduationYear: 2025,
      });

    expect(res.status).toBe(201);

    expect(res.body.message).toMatch(
      /check your email to verify your account/i
    );

    expect(res.body.user).toBeDefined();
    expect(res.body.user.role).toBe("student");
  });

  it("registers a company successfully", async () => {
    const res = await request(app)
      .post("/api/auth/register")
      .send({
        name: "HR Manager",
        email: "hr@company.com",
        password: "Password@123",
        role: "company",
        companyName: "TechCorp",
      });

    expect(res.status).toBe(201);
    expect(res.body.user).toBeDefined();
    expect(res.body.user.role).toBe("company");
  });

  it("rejects duplicate email", async () => {
    await request(app)
      .post("/api/auth/register")
      .send({
        name: "User One",
        email: "dup@test.com",
        password: "Password@123",
        role: "student",
        branch: "CSE",
        cgpa: 8.0,
        graduationYear: 2025,
      });

    const res = await request(app)
      .post("/api/auth/register")
      .send({
        name: "User Two",
        email: "dup@test.com",
        password: "Password@123",
        role: "student",
        branch: "IT",
        cgpa: 7.5,
        graduationYear: 2025,
      });

    expect(res.status).toBe(409);
    expect(res.body.error).toMatch(/already exists/i);
  });

  it("rejects invalid role", async () => {
    const res = await request(app)
      .post("/api/auth/register")
      .send({
        name: "Bad Actor",
        email: "bad@test.com",
        password: "Password@123",
        role: "superuser",
      });

    expect(res.status).toBe(400);
  });
});

// POST /api/auth/login
describe("POST /api/auth/login", () => {
  // Create an approved user before each login test
  beforeEach(async () => {
    await User.create({
      name: "Approved User",
      email: "approved@test.com",
      password: "Password@123",
      role: "student",
      branch: "CSE",
      cgpa: 8.0,
      graduationYear: 2025,
      isApproved: true,
    });
  });

  it("returns JWT for valid approved user", async () => {
    const res = await request(app)
      .post("/api/auth/login")
      .send({
        email: "approved@test.com",
        password: "Password@123",
      });

    expect(res.status).toBe(200);
    expect(res.body.token).toBeDefined();
    expect(res.body.user.email).toBe("approved@test.com");
  });

  it("rejects wrong password", async () => {
    const res = await request(app)
      .post("/api/auth/login")
      .send({
        email: "approved@test.com",
        password: "WrongPassword",
      });

    expect(res.status).toBe(401);
    expect(res.body.error).toMatch(/invalid credentials/i);
  });

  it("rejects unapproved user", async () => {
    await User.create({
      name: "Pending User",
      email: "pending@test.com",
      password: "Password@123",
      role: "student",
      branch: "IT",
      cgpa: 7.0,
      graduationYear: 2025,
      isApproved: false,
    });

    const res = await request(app)
      .post("/api/auth/login")
      .send({
        email: "pending@test.com",
        password: "Password@123",
      });

    expect(res.status).toBe(403);
    expect(res.body.error).toMatch(/pending admin approval/i);
  });

  it("rejects missing credentials", async () => {
    const res = await request(app)
      .post("/api/auth/login")
      .send({
        email: "approved@test.com",
      });

    expect(res.status).toBe(400);
  });
});

// GET /api/auth/me
describe("GET /api/auth/me", () => {
  it("returns user for valid token", async () => {
    await User.create({
      name: "Me User",
      email: "me@test.com",
      password: "Password@123",
      role: "student",
      branch: "CSE",
      cgpa: 8.5,
      graduationYear: 2025,
      isApproved: true,
    });

    const loginRes = await request(app)
      .post("/api/auth/login")
      .send({
        email: "me@test.com",
        password: "Password@123",
      });

    expect(loginRes.status).toBe(200);
    expect(loginRes.body.token).toBeDefined();

    const token = loginRes.body.token;

    const res = await request(app)
      .get("/api/auth/me")
      .set("Authorization", `Bearer ${token}`);

    expect(res.status).toBe(200);
    expect(res.body.user.email).toBe("me@test.com");
  });

  it("rejects missing token", async () => {
    const res = await request(app).get("/api/auth/me");

    expect(res.status).toBe(401);
  });
});

// GET /api/health
describe("GET /api/health", () => {
  it("returns ok status", async () => {
    const res = await request(app).get("/api/health");

    expect(res.status).toBe(200);
    expect(res.body.status).toBe("ok");
  });
});
