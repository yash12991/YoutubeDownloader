const express = require('express');
const cors = require('cors');
const youtubedl = require('youtube-dl-exec');
const path = require('path');
const fs = require('fs');

const app = express();
app.use(cors());
app.use(express.json());

// In-memory store for jobs
const jobs = {};

app.post('/start', (req, res) => {
    let { url, quality } = req.body;
    if (!url) return res.status(400).json({ error: 'URL is required' });

    const jobId = Math.random().toString(36).substring(2, 15);
    let formatOption = 'bestvideo[ext=mp4]+bestaudio[ext=m4a]/best[ext=mp4]/best';
    let ext = 'mp4';

    if (quality === 'audio') {
        formatOption = 'bestaudio';
        ext = 'mp3';
    } else if (quality) {
        formatOption = `bestvideo[height<=${quality}][ext=mp4]+bestaudio[ext=m4a]/best[height<=${quality}][ext=mp4]/best`;
    }

    const tempFileName = `download_${jobId}.%(ext)s`;
    const tempFilePath = path.join(__dirname, tempFileName);

    const options = {
        noWarnings: true,
        format: formatOption,
        output: tempFilePath,
        cookiesFromBrowser: 'firefox', // Added to bypass bot check
        jsRuntimes: 'node', // Required to solve YouTube's recent JS n-challenge
        postprocessorArgs: 'ffmpeg:-threads 2' // Prevents laptop from thermal crashing during merge
    };

    if (quality === 'audio') {
        options.extractAudio = true;
        options.audioFormat = 'mp3';
    } else {
        options.mergeOutputFormat = 'mp4';
    }

    // Initialize job state
    jobs[jobId] = {
        status: 'starting',
        progress: '0%',
        fileUrl: null,
        filename: 'video.' + ext
    };

    // Get the title first, then start downloading
    youtubedl(url, { dumpSingleJson: true, noWarnings: true, cookiesFromBrowser: 'firefox', jsRuntimes: 'node' })
        .then(info => {
            if (info && info.title) {
                const safeTitle = info.title.replace(/[^a-z0-9]/gi, '_').toLowerCase();
                jobs[jobId].filename = `${safeTitle}.${ext}`;
            }

            jobs[jobId].status = 'downloading';
            console.log(`[Job ${jobId}] Starting download...`);
            
            // Start the actual download subprocess
            const subprocess = youtubedl.exec(url, options);

            subprocess.stdout.on('data', (data) => {
                const output = data.toString();
                // Parse percentage e.g. "[download]  45.0% of ..."
                const match = output.match(/\[download\]\s+(\d+\.\d+)%/);
                if (match && match[1]) {
                    jobs[jobId].progress = match[1] + '%';
                } else {
                    const sizeMatch = output.match(/\[download\]\s+([\d\.]+(?:KiB|MiB|GiB))/);
                    if (sizeMatch && sizeMatch[1]) {
                        jobs[jobId].progress = sizeMatch[1];
                    } else if (output.includes('Merging formats')) {
                        jobs[jobId].status = 'merging';
                        jobs[jobId].progress = 'Merging...';
                        console.log(`[Job ${jobId}] Merging formats...`);
                    }
                }
            });

            subprocess.on('close', (code) => {
                console.log(`[Job ${jobId}] Exited with code ${code}`);
                if (code === 0) {
                    jobs[jobId].status = 'done';
                    // yt-dlp might have replaced %(ext)s with mp4 or mp3
                    const files = fs.readdirSync(__dirname);
                    const downloadedFile = files.find(f => f.startsWith(`download_${jobId}.`));
                    if (downloadedFile) {
                        jobs[jobId].localFilePath = path.join(__dirname, downloadedFile);
                        jobs[jobId].fileUrl = `http://localhost:4000/file?jobId=${jobId}`;
                    } else {
                        jobs[jobId].status = 'error';
                        jobs[jobId].error = 'File not found after processing';
                    }
                } else {
                    jobs[jobId].status = 'error';
                    jobs[jobId].error = `Process exited with code ${code}`;
                }
            });
        })
        .catch(err => {
            jobs[jobId].status = 'error';
            jobs[jobId].error = 'Failed to fetch video info';
            console.error(err);
        });

    res.json({ jobId });
});

app.get('/status', (req, res) => {
    const { jobId } = req.query;
    if (!jobId || !jobs[jobId]) {
        return res.status(404).json({ error: 'Job not found' });
    }
    res.json(jobs[jobId]);
});

app.get('/file', (req, res) => {
    const { jobId } = req.query;
    const job = jobs[jobId];
    if (!job || !job.localFilePath || !fs.existsSync(job.localFilePath)) {
        return res.status(404).send('File not found or expired');
    }

    res.download(job.localFilePath, job.filename, (err) => {
        // Cleanup after download
        try {
            if (fs.existsSync(job.localFilePath)) {
                fs.unlinkSync(job.localFilePath);
            }
            delete jobs[jobId];
        } catch (e) {
            console.error('Failed to cleanup', e);
        }
    });
});

const PORT = process.env.PORT || 4000;
app.listen(PORT, () => {
    console.log(`Backend server running on http://localhost:${PORT}`);
});
