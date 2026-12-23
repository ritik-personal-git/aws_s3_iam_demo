
const express = require("express");
const cors = require("cors");
const multer = require("multer");
const session = require("express-session");
const dotenv = require("dotenv");

const {
  S3Client,
  PutObjectCommand,
  ListObjectsV2Command,
  GetObjectCommand,
  DeleteObjectCommand
} = require("@aws-sdk/client-s3");

const { STSClient, GetCallerIdentityCommand } =
  require("@aws-sdk/client-sts");

const { getSignedUrl } =
  require("@aws-sdk/s3-request-presigner");

dotenv.config();

const app = express();

app.use(express.json());

app.use(cors({
  origin: "http://localhost:5173",
  credentials: true
}));

app.use(session({
  secret: process.env.SESSION_SECRET,
  resave: false,
  saveUninitialized: false,
  cookie: {
    httpOnly: true,
    secure: false, // localhost only; use true with HTTPS
    sameSite: "lax",
    maxAge: 30 * 60 * 1000
  }
}));

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 }
});

const bucket = process.env.S3_BUCKET_NAME;

// Match the AWS-verified ARN to an application role
const users = {
  [process.env.UPLOADER_ARN]: "uploader",
  [process.env.READER_ARN]: "reader",
  [process.env.DELETER_ARN]: "deleter"
};

// Middleware: check login
function authenticate(req, res, next) {
  if (!req.session.awsCredentials) {
    return res.status(401).json({
      message: "Please login first"
    });
  }

  next();
}

// Middleware: check role
function allowRole(role) {
  return (req, res, next) => {
    if (req.session.role !== role) {
      return res.status(403).json({
        message: "Access denied: insufficient permissions"
      });
    }

    next();
  };
}

// LOGIN
app.post("/login", async (req, res) => {
  try {
    const { accessKeyId, secretAccessKey } = req.body;

    if (!accessKeyId || !secretAccessKey) {
      return res.status(400).json({
        message: "Enter both AWS credentials"
      });
    }

    const credentials = {
      accessKeyId,
      secretAccessKey
    };

    const sts = new STSClient({
      region: process.env.AWS_REGION,
      credentials
    });

    // AWS verifies the IAM identity
    const identity = await sts.send(
      new GetCallerIdentityCommand({})
    );

    const role = users[identity.Arn];

    if (!role) {
      return res.status(403).json({
        message: "This IAM user is not registered in the application"
      });
    }

    // Keep credentials on the server, not in the browser
    req.session.awsCredentials = credentials;
    req.session.role = role;
    req.session.arn = identity.Arn;

    req.session.save((error) => {
      if (error) {
        return res.status(500).json({
          message: "Session creation failed"
        });
      }

      res.json({
        message: "Login successful",
        role
      });
    });

  } catch (error) {
    console.error("Authentication failed:", error.message);

    res.status(401).json({
      message: "Invalid AWS credentials"
    });
  }
});

// LOGOUT
app.post("/logout", authenticate, (req, res) => {
  req.session.destroy(() => {
    res.clearCookie("connect.sid");
    res.json({ message: "Logged out successfully" });
  });
});

// Create an S3 client using the authenticated IAM user
function getS3Client(req) {
  return new S3Client({
    region: process.env.AWS_REGION,
    credentials: req.session.awsCredentials
  });
}

// UPLOAD: uploader only
app.post(
  "/upload",
  authenticate,
  allowRole("uploader"),
  upload.single("file"),
  async (req, res) => {
    try {
      if (!req.file) {
        return res.status(400).json({
          message: "Select a file"
        });
      }

      const s3 = getS3Client(req);

      await s3.send(new PutObjectCommand({
        Bucket: bucket,
        Key: `${Date.now()}-${req.file.originalname}`,
        Body: req.file.buffer,
        ContentType: req.file.mimetype
      }));

      res.json({
        message: "File uploaded successfully"
      });

    } catch (error) {
      console.error(error);
      res.status(500).json({
        message: "Upload failed"
      });
    }
  }
);

// LIST FILES: reader and deleter
app.get(
  "/files",
  authenticate,
  async (req, res) => {
    try {
      if (!["reader", "deleter"].includes(req.session.role)) {
        return res.status(403).json({
          message: "Access denied"
        });
      }

      const s3 = getS3Client(req);

      const result = await s3.send(
        new ListObjectsV2Command({
          Bucket: bucket
        })
      );

      res.json(result.Contents || []);

    } catch (error) {
      console.error(error);
      res.status(500).json({
        message: "Could not list files"
      });
    }
  }
);

// READ/DOWNLOAD: reader only
app.get(
  "/download/:key",
  authenticate,
  allowRole("reader"),
  async (req, res) => {
    try {
      const s3 = getS3Client(req);

      const url = await getSignedUrl(
        s3,
        new GetObjectCommand({
          Bucket: bucket,
          Key: req.params.key
        }),
        { expiresIn: 60 }
      );

      res.json({ url });

    } catch (error) {
      console.error(error);
      res.status(500).json({
        message: "Download failed"
      });
    }
  }
);

// DELETE: deleter only
app.delete(
  "/files/:key",
  authenticate,
  allowRole("deleter"),
  async (req, res) => {
    try {
      const s3 = getS3Client(req);

      await s3.send(new DeleteObjectCommand({
        Bucket: bucket,
        Key: req.params.key
      }));

      res.json({
        message: "File deleted successfully"
      });

    } catch (error) {
      console.error(error);
      res.status(500).json({
        message: "Delete failed"
      });
    }
  }
);

app.listen(process.env.PORT || 5000, () => {
  console.log("Express server running on port 5000");
});
