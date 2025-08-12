// --- DOM Elements ---
const recordBtn = document.getElementById('record-btn');
const stopRecordBtn = document.getElementById('stop-record-btn');
const recordingsList = document.getElementById('recordings-list');
const mainContent = document.getElementById('main-content');


// --- State ---
let mediaRecorder;
let recordedChunks = [];
let mediaStream;

// --- Event Listeners ---
recordBtn.addEventListener('click', startRecording);
stopRecordBtn.addEventListener('click', stopRecording);


// --- Functions ---
async function startRecording() {
    try {
        // We'll record the main content area which includes the iframe and AI panel
        mediaStream = await navigator.mediaDevices.getDisplayMedia({
            video: { mediaSource: "browser" },
            audio: true,
        });

        recordBtn.disabled = true;
        stopRecordBtn.disabled = false;
        
        recordedChunks = [];
        mediaRecorder = new MediaRecorder(mediaStream, { mimeType: 'video/webm' });
        
        mediaRecorder.ondataavailable = (event) => {
            if (event.data.size > 0) {
                recordedChunks.push(event.data);
            }
        };

        mediaRecorder.onstop = () => {
            const blob = new Blob(recordedChunks, { type: 'video/webm' });
            const url = URL.createObjectURL(blob);
            
            const li = document.createElement('li');
            const a = document.createElement('a');
            a.href = url;
            const recordingName = `recording-${new Date().toISOString()}.webm`;
            a.textContent = recordingName;
            a.download = recordingName;
            li.appendChild(a);
            recordingsList.appendChild(li);

            // Clean up
            recordedChunks = [];
        };

        mediaRecorder.start();

    } catch (err) {
        console.error("Error starting recording:", err);
        alert("Could not start recording. Please grant screen sharing permissions.");
        recordBtn.disabled = false;
        stopRecordBtn.disabled = true;
    }
}

function stopRecording() {
    if (mediaRecorder && mediaRecorder.state !== 'inactive') {
        mediaRecorder.stop();
    }
    if (mediaStream) {
        mediaStream.getTracks().forEach(track => track.stop());
    }
    
    recordBtn.disabled = false;
    stopRecordBtn.disabled = true;
}

