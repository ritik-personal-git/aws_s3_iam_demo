
import { useEffect, useState } from "react";

const API = "http://localhost:5000";

function App() {
  const [accessKeyId, setAccessKeyId] = useState("");
  const [secretAccessKey, setSecretAccessKey] = useState("");
  const [role, setRole] = useState("");
  const [file, setFile] = useState(null);
  const [files, setFiles] = useState([]);
  const [message, setMessage] = useState("");

  // Login using IAM credentials
  const login = async () => {
    try {
      const response = await fetch(`${API}/login`, {
        method: "POST",
        credentials: "include",
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          accessKeyId,
          secretAccessKey
        })
      });

      const result = await response.json();

      if (!response.ok) {
        throw new Error(result.message);
      }

      setRole(result.role);
      setAccessKeyId("");
      setSecretAccessKey("");
      setMessage("Login successful");

    } catch (error) {
      setMessage(error.message);
    }
  };

  // Load files for reader and deleter
  const loadFiles = async () => {
    try {
      const response = await fetch(`${API}/files`, {
        credentials: "include"
      });

      const result = await response.json();

      if (!response.ok) {
        throw new Error(result.message);
      }

      setFiles(result);

    } catch (error) {
      setMessage(error.message);
    }
  };

  useEffect(() => {
    if (role === "reader" || role === "deleter") {
      loadFiles();
    }
  }, [role]);

  // Upload file
  const uploadFile = async () => {
    if (!file) {
      setMessage("Please select a file");
      return;
    }

    const data = new FormData();
    data.append("file", file);

    try {
      const response = await fetch(`${API}/upload`, {
        method: "POST",
        credentials: "include",
        body: data
      });

      const result = await response.json();
      setMessage(result.message);

    } catch (error) {
      setMessage("Upload failed");
    }
  };

  // Download file
  const downloadFile = async (key) => {
    try {
      const response = await fetch(
        `${API}/download/${encodeURIComponent(key)}`,
        { credentials: "include" }
      );

      const result = await response.json();

      if (!response.ok) {
        throw new Error(result.message);
      }

      window.location.href = result.url;

    } catch (error) {
      setMessage(error.message);
    }
  };

  // Delete file
  const deleteFile = async (key) => {
    try {
      const response = await fetch(
        `${API}/files/${encodeURIComponent(key)}`,
        {
          method: "DELETE",
          credentials: "include"
        }
      );

      const result = await response.json();

      setMessage(result.message);

      if (response.ok) {
        loadFiles();
      }

    } catch (error) {
      setMessage("Delete failed");
    }
  };

  // Logout
  const logout = async () => {
    await fetch(`${API}/logout`, {
      method: "POST",
      credentials: "include"
    });

    setRole("");
    setFiles([]);
    setFile(null);
    setMessage("Logged out");
  };

  return (
    <div style={{ padding: "30px", fontFamily: "Arial" }}>
      <h2>Private S3 File Manager</h2>

      {!role ? (
        <div>
          <h3>IAM User Login</h3>

          <input
            placeholder="Access Key ID"
            value={accessKeyId}
            onChange={(e) => setAccessKeyId(e.target.value)}
          />

          <br /><br />

          <input
            type="password"
            placeholder="Secret Access Key"
            value={secretAccessKey}
            onChange={(e) =>
              setSecretAccessKey(e.target.value)
            }
          />

          <br /><br />

          <button onClick={login}>Login</button>
        </div>
      ) : (
        <div>
          <h3>Welcome! Role: {role}</h3>

          {role === "uploader" && (
            <div>
              <h3>Upload File</h3>

              <input
                type="file"
                onChange={(e) => setFile(e.target.files[0])}
              />

              <br /><br />

              <button onClick={uploadFile}>
                Upload to S3
              </button>
            </div>
          )}

          {role === "reader" && (
            <div>
              <h3>Available Files</h3>

              {files.map((item) => (
                <div key={item.Key}>
                  {item.Key}
                  {" "}
                  <button
                    onClick={() => downloadFile(item.Key)}
                  >
                    Download
                  </button>
                </div>
              ))}
            </div>
          )}

          {role === "deleter" && (
            <div>
              <h3>Manage Files</h3>

              {files.map((item) => (
                <div key={item.Key}>
                  {item.Key}
                  {" "}
                  <button
                    onClick={() => deleteFile(item.Key)}
                  >
                    Delete
                  </button>
                </div>
              ))}
            </div>
          )}

          <br />

          <button onClick={logout}>Logout</button>
        </div>
      )}

      <p>{message}</p>
    </div>
  );
}

export default App;
