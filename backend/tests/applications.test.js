
const request = require("supertest");
const mongoose = require("mongoose");
const { app } = require("../server");

const User = require("../models/User");
const Job = require("../models/Job");
const Application = require("../models/Application");

jest.setTimeout(30000);

const TEST_DB =
  process.env.TEST_MONGO_URI ||
  "mongodb://127.0.0.1:27017/campus_placement_test_applications";

let studentToken;
let companyToken;

const loginUser = async (email, password = "Password@123") => {
  const res = await request(app)
    .post("/api/auth/login")
    .send({ email, password });

  if (res.status !== 200 || !res.body.token) {
    throw new Error(
      `Login failed for ${email}: ${JSON.stringify(res.body)}`
    );
  }

  return res.body.token;
};

const createApprovedStudent = async (overrides = {}) => {
  const student = await User.create({
    name: "Test Student",
    email: `student${Date.now()}${Math.random()}@test.com`,
    password: "Password@123",
    role: "student",
    branch: "CSE",
    cgpa: 8.5,
    graduationYear: 2025,
    skills: ["React", "Node.js"],
    isApproved: true,
    ...overrides,
  });

  const token = await loginUser(student.email);

  return { ...student.toObject(), _id: student._id, token };
};

const createApprovedCompany = async () => {
  const company = await User.create({
    name: "Test Company",
    email: `company${Date.now()}${Math.random()}@test.com`,
    password: "Password@123",
    role: "company",
    companyName: "TestCorp",
    isApproved: true,
  });

  const token = await loginUser(company.email);

  return { ...company.toObject(), _id: company._id, token };
};

const createJob = async (companyId, overrides = {}) => {
  return await Job.create({
    title: "Backend Engineer",
    description:
      "We need a backend engineer with Node.js and MongoDB experience for building REST APIs and microservices.",
    requiredSkills: ["Node.js", "MongoDB", "Express"],
    minCGPA: 7.0,
    allowedBranches: ["CSE", "IT"],
    ctc: "8-12 LPA",
    location: "Bangalore",
    jobType: "full-time",
    deadline: new Date(
      Date.now() + 30 * 24 * 60 * 60 * 1000
    ),
    company: companyId,
    ...overrides,
  });
};

beforeAll(async () => {
  await mongoose.connect(TEST_DB);
}, 30000);

afterAll(async () => {
  if (mongoose.connection.readyState === 1) {
    await Promise.all([
      Application.deleteMany({}),
      Job.deleteMany({}),
      User.deleteMany({
        email: /@test\.com$/,
      }),
    ]);

    await mongoose.connection.close();
  }
}, 30000);

beforeEach(async () => {
  await Promise.all([
    Application.deleteMany({}),
    Job.deleteMany({}),
    User.deleteMany({}),
  ]);
});

// POST /api/applications
describe("POST /api/applications", () => {
  it("student can apply to an eligible job", async () => {
    const student = await createApprovedStudent();
    const company = await createApprovedCompany();
    const job = await createJob(company._id);

    const res = await request(app)
      .post("/api/applications")
      .set("Authorization", `Bearer ${student.token}`)
      .send({ jobId: job._id.toString() });

    expect(res.status).toBe(201);
    expect(res.body).toBeDefined();
  }, 30000);

  it("blocks student below minimum CGPA", async () => {
    const student = await createApprovedStudent({ cgpa: 5.0 });
    const company = await createApprovedCompany();
    const job = await createJob(company._id, { minCGPA: 7.0 });

    const res = await request(app)
      .post("/api/applications")
      .set("Authorization", `Bearer ${student.token}`)
      .send({ jobId: job._id.toString() });

    expect([400, 403]).toContain(res.status);
  });

  it("blocks duplicate applications", async () => {
    const student = await createApprovedStudent();
    const company = await createApprovedCompany();
    const job = await createJob(company._id);

    const firstRes = await request(app)
      .post("/api/applications")
      .set("Authorization", `Bearer ${student.token}`)
      .send({ jobId: job._id.toString() });

    expect(firstRes.status).toBe(201);

    const secondRes = await request(app)
      .post("/api/applications")
      .set("Authorization", `Bearer ${student.token}`)
      .send({ jobId: job._id.toString() });

    expect([400, 409]).toContain(secondRes.status);
  });

  it("blocks company from applying", async () => {
    const company = await createApprovedCompany();
    const anotherCompany = await createApprovedCompany();
    const job = await createJob(anotherCompany._id);

    const res = await request(app)
      .post("/api/applications")
      .set("Authorization", `Bearer ${company.token}`)
      .send({ jobId: job._id.toString() });

    expect(res.status).toBe(403);
  });

  it("blocks application to expired job", async () => {
    const student = await createApprovedStudent();
    const company = await createApprovedCompany();

    const job = await createJob(company._id, {
      deadline: new Date(Date.now() - 24 * 60 * 60 * 1000),
    });

    const res = await request(app)
      .post("/api/applications")
      .set("Authorization", `Bearer ${student.token}`)
      .send({ jobId: job._id.toString() });

    expect([400, 403]).toContain(res.status);
  });

  it("blocks branch-ineligible student", async () => {
    const student = await createApprovedStudent({ branch: "MECH" });
    const company = await createApprovedCompany();

    const job = await createJob(company._id, {
      allowedBranches: ["CSE", "IT"],
    });

    const res = await request(app)
      .post("/api/applications")
      .set("Authorization", `Bearer ${student.token}`)
      .send({ jobId: job._id.toString() });

    expect([400, 403]).toContain(res.status);
  });
});

// GET /api/applications/mine
describe("GET /api/applications/mine", () => {
  it("returns student's own applications", async () => {
    const student = await createApprovedStudent();
    const company = await createApprovedCompany();
    const job = await createJob(company._id);

    await Application.create({
      student: student._id,
      job: job._id,
      status: "applied",
    });

    const res = await request(app)
      .get("/api/applications/mine")
      .set("Authorization", `Bearer ${student.token}`);

    expect(res.status).toBe(200);
  });

  it("blocks company from accessing student applications", async () => {
    const company = await createApprovedCompany();

    const res = await request(app)
      .get("/api/applications/mine")
      .set("Authorization", `Bearer ${company.token}`);

    expect(res.status).toBe(403);
  });
});

// PATCH /api/applications/:id/status
describe("PATCH /api/applications/:id/status", () => {
  it("company can update application status", async () => {
    const student = await createApprovedStudent();
    const company = await createApprovedCompany();
    const job = await createJob(company._id);

    const application = await Application.create({
      student: student._id,
      job: job._id,
      status: "applied",
    });

    const res = await request(app)
      .patch(`/api/applications/${application._id}/status`)
      .set("Authorization", `Bearer ${company.token}`)
      .send({ status: "shortlisted" });

    expect(res.status).toBe(200);
  });

  it("rejects invalid status value", async () => {
    const student = await createApprovedStudent();
    const company = await createApprovedCompany();
    const job = await createJob(company._id);

    const application = await Application.create({
      student: student._id,
      job: job._id,
      status: "applied",
    });

    const res = await request(app)
      .patch(`/api/applications/${application._id}/status`)
      .set("Authorization", `Bearer ${company.token}`)
      .send({ status: "invalid_status" });

    expect(res.status).toBe(400);
  });
});
