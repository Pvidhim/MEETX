import React, { useEffect, useRef, useState } from 'react'
import io from "socket.io-client";
import { Badge, IconButton, TextField } from '@mui/material';
import { Button } from '@mui/material';
import VideocamIcon from '@mui/icons-material/Videocam';
import VideocamOffIcon from '@mui/icons-material/VideocamOff'
import styles from "../styles/videoComponent.module.css";
import CallEndIcon from '@mui/icons-material/CallEnd'
import MicIcon from '@mui/icons-material/Mic'
import MicOffIcon from '@mui/icons-material/MicOff'
import ScreenShareIcon from '@mui/icons-material/ScreenShare';
import StopScreenShareIcon from '@mui/icons-material/StopScreenShare'
import ChatIcon from '@mui/icons-material/Chat'
import PeopleIcon from '@mui/icons-material/People'
import server from '../environment';

const server_url = server;

var connections = {};

const peerConfigConnections = {
    "iceServers": [
        { "urls": "stun:stun.l.google.com:19302" }
    ]
}

export default function VideoMeetComponent() {

    var socketRef = useRef();
    let socketIdRef = useRef();

    let localVideoref = useRef();
    let localVideoGridRef = useRef();

    let [videoAvailable, setVideoAvailable] = useState(true);

    let [audioAvailable, setAudioAvailable] = useState(true);

    let [video, setVideo] = useState(true);

    let [audio, setAudio] = useState(true);

    let [screen, setScreen] = useState();

    let [showModal, setModal] = useState(true);

    let [showParticipants, setShowParticipants] = useState(false);

    let [screenAvailable, setScreenAvailable] = useState();

    let [messages, setMessages] = useState([])

    let [message, setMessage] = useState("");

    let [newMessages, setNewMessages] = useState(3);

    let [askForUsername, setAskForUsername] = useState(true);

    let [username, setUsername] = useState("");

    const videoRef = useRef([])

    let [videos, setVideos] = useState([])

    // Track all participants who have joined (by socket ID)
    let [participants, setParticipants] = useState([])
    
    // Track local video stream
    let [localVideoStream, setLocalVideoStream] = useState(null)

    // TODO
    // if(isChrome() === false) {


    // }

    // Run once on mount: obtain camera/mic/display permissions
    useEffect(() => {
        console.log("HELLO")
        getPermissions();

    }, [])

    let getDislayMedia = () => {
        if (screen) {
            if (navigator.mediaDevices.getDisplayMedia) {
                navigator.mediaDevices.getDisplayMedia({ video: true, audio: true })
                    .then(getDislayMediaSuccess)
                    .then((stream) => { })
                    .catch((e) => console.log(e))
            }
        }
    }

    const getPermissions = async () => {
        try {
            const videoPermission = await navigator.mediaDevices.getUserMedia({ video: true });
            if (videoPermission) {
                setVideoAvailable(true);
                console.log('Video permission granted');
            } else {
                setVideoAvailable(false);
                console.log('Video permission denied');
            }

            const audioPermission = await navigator.mediaDevices.getUserMedia({ audio: true });
            if (audioPermission) {
                setAudioAvailable(true);
                console.log('Audio permission granted');
            } else {
                setAudioAvailable(false);
                console.log('Audio permission denied');
            }

            if (navigator.mediaDevices.getDisplayMedia) {
                setScreenAvailable(true);
            } else {
                setScreenAvailable(false);
            }

            if (videoAvailable || audioAvailable) {
                const userMediaStream = await navigator.mediaDevices.getUserMedia({ video: videoAvailable, audio: audioAvailable });
                if (userMediaStream) {
                    window.localStream = userMediaStream;
                    setLocalVideoStream(userMediaStream);
                    if (localVideoref.current) {
                        localVideoref.current.srcObject = userMediaStream;
                    }
                }
            }
        } catch (error) {
            console.log(error);
        }
    };

    // Effect to get initial media stream when component mounts and video/audio are ready
    useEffect(() => {
        if (video !== undefined && audio !== undefined && !window.localStream && askForUsername === false) {
            getUserMedia();
        }
    }, [video, audio, askForUsername])

    // Effect to sync track enabled state with video/audio state when stream exists
    useEffect(() => {
        if (!window.localStream) {
            return;
        }
        
        const videoTracks = window.localStream.getVideoTracks();
        const audioTracks = window.localStream.getAudioTracks();
        
        // Filter out black/silence tracks - only work with real media tracks
        // Black tracks typically have empty labels, real camera tracks have device names
        const realVideoTracks = videoTracks.filter(track => {
            return track.label && track.label.length > 0 && track.readyState === 'live';
        });
        
        // Real audio tracks have labels from actual microphones
        const realAudioTracks = audioTracks.filter(track => {
            return track.label && 
                   track.label.length > 0 && 
                   track.readyState === 'live' &&
                   !track.label.toLowerCase().includes('silence');
        });
        
        // Sync video tracks
        if (realVideoTracks.length > 0) {
            realVideoTracks.forEach(track => {
                if (track.enabled !== video) {
                    track.enabled = video;
                    console.log(`Video track "${track.label}" enabled set to: ${video}`);
                }
            });
        }
        
        // Sync audio tracks
        if (realAudioTracks.length > 0) {
            realAudioTracks.forEach(track => {
                if (track.enabled !== audio) {
                    track.enabled = audio;
                    console.log(`Audio track "${track.label}" enabled set to: ${audio}`);
                }
            });
        }
    }, [video, audio])

    // Sync local video ref with stream
    useEffect(() => {
        if (localVideoref.current && localVideoStream) {
            localVideoref.current.srcObject = localVideoStream;
        }
    }, [localVideoStream])

    // Sync local video grid ref with stream
    useEffect(() => {
        if (localVideoGridRef.current && window.localStream) {
            console.log("Setting local grid video stream:", window.localStream);
            localVideoGridRef.current.srcObject = window.localStream;
        }
    }, [localVideoStream, askForUsername])

    let getMedia = () => {
        setVideo(videoAvailable);
        setAudio(audioAvailable);
        connectToSocketServer();
    }




    let getUserMediaSuccess = (stream) => {
        try {
            window.localStream.getTracks().forEach(track => track.stop())
        } catch (e) { console.log(e) }

        window.localStream = stream
        setLocalVideoStream(stream)
        localVideoref.current.srcObject = stream

        // Set initial track states based on current video/audio state
        stream.getVideoTracks().forEach(track => {
            track.enabled = video;
            console.log(`New video track "${track.label}" enabled: ${track.enabled}`);
        });
        
        stream.getAudioTracks().forEach(track => {
            track.enabled = audio;
            console.log(`New audio track "${track.label}" enabled: ${track.enabled}`);
        });

        for (let id in connections) {
            if (id === socketIdRef.current) continue

            connections[id].addStream(window.localStream)

            connections[id].createOffer().then((description) => {
                console.log(description)
                connections[id].setLocalDescription(description)
                    .then(() => {
                        socketRef.current.emit('signal', id, JSON.stringify({ 'sdp': connections[id].localDescription }))
                    })
                    .catch(e => console.log(e))
            })
        }

        stream.getTracks().forEach(track => {
            track.onended = () => {
                console.log(`Track ended: ${track.kind}`);
                if (track.kind === 'video') {
                    setVideo(false);
                } else if (track.kind === 'audio') {
                    setAudio(false);
                }
            };
        });
    }

    let getUserMedia = () => {
        if ((video && videoAvailable) || (audio && audioAvailable)) {
            navigator.mediaDevices.getUserMedia({ video: video, audio: audio })
                .then(getUserMediaSuccess)
                .then((stream) => { })
                .catch((e) => console.log(e))
        } else {
            try {
                let tracks = localVideoref.current.srcObject.getTracks()
                tracks.forEach(track => track.stop())
            } catch (e) { }
        }
    }





    let getDislayMediaSuccess = (stream) => {
        console.log("HERE")
        try {
            window.localStream.getTracks().forEach(track => track.stop())
        } catch (e) { console.log(e) }

        window.localStream = stream
        setLocalVideoStream(stream)
        localVideoref.current.srcObject = stream

        for (let id in connections) {
            if (id === socketIdRef.current) continue

            connections[id].addStream(window.localStream)

            connections[id].createOffer().then((description) => {
                connections[id].setLocalDescription(description)
                    .then(() => {
                        socketRef.current.emit('signal', id, JSON.stringify({ 'sdp': connections[id].localDescription }))
                    })
                    .catch(e => console.log(e))
            })
        }

        stream.getTracks().forEach(track => track.onended = () => {
            setScreen(false)

            try {
                let tracks = localVideoref.current.srcObject.getTracks()
                tracks.forEach(track => track.stop())
            } catch (e) { console.log(e) }

            let blackSilence = (...args) => new MediaStream([black(...args), silence()])
            window.localStream = blackSilence()
            setLocalVideoStream(blackSilence())
            localVideoref.current.srcObject = window.localStream

            getUserMedia()

        })
    }

    let gotMessageFromServer = (fromId, message) => {
        var signal = JSON.parse(message)

        if (fromId !== socketIdRef.current) {
            if (signal.sdp) {
                connections[fromId].setRemoteDescription(new RTCSessionDescription(signal.sdp)).then(() => {
                    if (signal.sdp.type === 'offer') {
                        connections[fromId].createAnswer().then((description) => {
                            connections[fromId].setLocalDescription(description).then(() => {
                                socketRef.current.emit('signal', fromId, JSON.stringify({ 'sdp': connections[fromId].localDescription }))
                            }).catch(e => console.log(e))
                        }).catch(e => console.log(e))
                    }
                }).catch(e => console.log(e))
            }

            if (signal.ice) {
                connections[fromId].addIceCandidate(new RTCIceCandidate(signal.ice)).catch(e => console.log(e))
            }
        }
    }




    let connectToSocketServer = () => {
        socketRef.current = io.connect(server_url, { secure: false })

        socketRef.current.on('signal', gotMessageFromServer)

        socketRef.current.on('connect', () => {
            socketRef.current.emit('join-call', window.location.href, username)
            socketIdRef.current = socketRef.current.id

            socketRef.current.on('chat-message', addMessage)

            socketRef.current.on('user-left', (id) => {
                setVideos((videos) => videos.filter((video) => video.socketId !== id))
                setParticipants((participants) => participants.filter((participant) => participant.socketId !== id))
            })

            socketRef.current.on('user-joined', (id, clients, clientsWithUsernames) => {
                // Update participants list using usernames from backend
                if (clientsWithUsernames && Array.isArray(clientsWithUsernames)) {
                    const updatedParticipants = clientsWithUsernames.map(client => ({
                        socketId: client.socketId,
                        username: client.username
                    }));
                    setParticipants(updatedParticipants);
                    
                    // Sync usernames to videos
                    setVideos(videos => {
                        return videos.map(video => {
                            const participant = updatedParticipants.find(p => p.socketId === video.socketId);
                            return participant ? { ...video, username: participant.username } : video;
                        });
                    });
                } else {
                    // Fallback if usernames not provided
                    setParticipants((prevParticipants) => {
                        const existingMap = new Map(prevParticipants.map(p => [p.socketId, p]))
                        const updatedParticipants = clients.map(socketId => {
                            const existing = existingMap.get(socketId)
                            if (existing) {
                                return existing
                            }
                            return {
                                socketId: socketId,
                                username: socketId === socketIdRef.current ? username : `User ${socketId.substring(0, 4)}`
                            }
                        })
                        return updatedParticipants
                    })
                }

                clients.forEach((socketListId) => {

                    connections[socketListId] = new RTCPeerConnection(peerConfigConnections)
                    // Wait for their ice candidate       
                    connections[socketListId].onicecandidate = function (event) {
                        if (event.candidate != null) {
                            socketRef.current.emit('signal', socketListId, JSON.stringify({ 'ice': event.candidate }))
                        }
                    }

                    // Wait for their video stream
                    connections[socketListId].onaddstream = (event) => {
                        console.log("FINDING ID: ", socketListId);

                        setVideos(videos => {
                            const videoExists = videos.find(video => video.socketId === socketListId);
                            
                            if (videoExists) {
                                // Update existing video stream
                                const updated = videos.map(video =>
                                    video.socketId === socketListId ? { ...video, stream: event.stream } : video
                                );
                                videoRef.current = updated;
                                return updated;
                            } else {
                                // Create new video - username will be synced by useEffect
                                const newVideo = {
                                    socketId: socketListId,
                                    stream: event.stream,
                                    autoplay: true,
                                    playsinline: true,
                                    username: `Participant ${socketListId.substring(0, 4)}`
                                };
                                const updated = [...videos, newVideo];
                                videoRef.current = updated;
                                return updated;
                            }
                        });
                    };


                    // Add the local video stream
                    if (window.localStream !== undefined && window.localStream !== null) {
                        connections[socketListId].addStream(window.localStream)
                    } else {
                        let blackSilence = (...args) => new MediaStream([black(...args), silence()])
                        window.localStream = blackSilence()
                        connections[socketListId].addStream(window.localStream)
                    }
                })

                if (id === socketIdRef.current) {
                    for (let id2 in connections) {
                        if (id2 === socketIdRef.current) continue

                        try {
                            connections[id2].addStream(window.localStream)
                        } catch (e) { }

                        connections[id2].createOffer().then((description) => {
                            connections[id2].setLocalDescription(description)
                                .then(() => {
                                    socketRef.current.emit('signal', id2, JSON.stringify({ 'sdp': connections[id2].localDescription }))
                                })
                                .catch(e => console.log(e))
                        })
                    }
                }
            })
        })
    }

    let silence = () => {
        let ctx = new AudioContext()
        let oscillator = ctx.createOscillator()
        let dst = oscillator.connect(ctx.createMediaStreamDestination())
        oscillator.start()
        ctx.resume()
        return Object.assign(dst.stream.getAudioTracks()[0], { enabled: false })
    }
    let black = ({ width = 640, height = 480 } = {}) => {
        let canvas = Object.assign(document.createElement("canvas"), { width, height })
        canvas.getContext('2d').fillRect(0, 0, width, height)
        let stream = canvas.captureStream()
        return Object.assign(stream.getVideoTracks()[0], { enabled: false })
    }

    // Handle video toggle - just update state, useEffect will handle track changes
    let handleVideo = () => {
        setVideo(prevVideo => {
            const newVideoState = !prevVideo;
            console.log("Video state changing to:", newVideoState);
            return newVideoState;
        });
    }
    
    // Handle audio toggle - just update state, useEffect will handle track changes
    let handleAudio = () => {
        setAudio(prevAudio => {
            const newAudioState = !prevAudio;
            console.log("Audio state changing to:", newAudioState);
            return newAudioState;
        });
    }

    useEffect(() => {
        if (screen !== undefined) {
            getDislayMedia();
        }
    }, [screen])
    let handleScreen = () => {
        setScreen(!screen);
    }

    let handleEndCall = () => {
        try {
            let tracks = localVideoref.current.srcObject.getTracks()
            tracks.forEach(track => track.stop())
        } catch (e) { }
        window.location.href = "/"
    }

    let openChat = () => {
        setModal(true);
        setNewMessages(0);
    }
    let closeChat = () => {
        setModal(false);
    }
    let handleMessage = (e) => {
        setMessage(e.target.value);
    }

    const addMessage = (data, sender, socketIdSender) => {
        setMessages((prevMessages) => [
            ...prevMessages,
            { sender: sender, data: data }
        ]);
        if (socketIdSender !== socketIdRef.current) {
            setNewMessages((prevNewMessages) => prevNewMessages + 1);
        }
    };



    let sendMessage = () => {
        console.log(socketRef.current);
        socketRef.current.emit('chat-message', message, username)
        setMessage("");

        // this.setState({ message: "", sender: username })
    }

    
    let connect = () => {
        setAskForUsername(false);
        getMedia();
        
        // Ensure the stream is available for the grid video
        setTimeout(() => {
            if (localVideoGridRef.current && window.localStream) {
                console.log("Connecting stream to grid after join:", window.localStream);
                localVideoGridRef.current.srcObject = window.localStream;
            }
        }, 100);
    }


    return (
        <div>

            {askForUsername === true ?

                <div>


                    <h2>Enter into Lobby </h2>
                    <TextField id="outlined-basic" label="Username" value={username} onChange={e => setUsername(e.target.value)} variant="outlined" />
                    <Button variant="contained" onClick={connect}>Connect</Button>


                    <div>
                        <video ref={localVideoref} autoPlay muted></video>
                    </div>

                </div> :


                <div className={styles.meetVideoContainer}>

                    {showModal ? <div className={styles.chatRoom}>

                        <div className={styles.chatContainer}>
                            <h1>Chat</h1>

                            <div className={styles.chattingDisplay}>

                                {messages.length !== 0 ? messages.map((item, index) => {

                                    console.log(messages)
                                    return (
                                        <div style={{ marginBottom: "20px" }} key={index}>
                                            <p style={{ fontWeight: "bold" }}>{item.sender}</p>
                                            <p>{item.data}</p>
                                        </div>
                                    )
                                }) : <p>No Messages Yet</p>}


                            </div>

                            <div className={styles.chattingArea}>
                                <TextField value={message} onChange={(e) => setMessage(e.target.value)} id="outlined-basic" label="Enter Your chat" variant="outlined" />
                                <Button variant='contained' onClick={sendMessage}>Send</Button>
                            </div>


                        </div>
                    </div> : <></>}

                    {showParticipants ? <div className={styles.participantsRoom}>
                        <div className={styles.participantsContainer}>
                            <h1>Participants ({participants.length})</h1>
                            <div className={styles.participantsList}>
                                {participants.map((participant) => (
                                    <div key={participant.socketId} className={styles.participantItem}>
                                        <div className={styles.participantAvatar}>
                                            {participant.username ? participant.username.charAt(0).toUpperCase() : participant.socketId.charAt(0).toUpperCase()}
                                        </div>
                                        <div>
                                            <p style={{ fontWeight: "bold" }}>
                                                {participant.socketId === socketIdRef.current ? `${participant.username} (You)` : participant.username}
                                            </p>
                                            <p style={{ fontSize: "0.8rem", color: "#666" }}>
                                                {participant.socketId === socketIdRef.current ? "Host" : "Participant"}
                                            </p>
                                            <p style={{ fontSize: "0.7rem", color: "#999" }}>ID: {participant.socketId}</p>
                                        </div>
                                    </div>
                                ))}
                            </div>
                        </div>
                    </div> : <></>}


                    <div className={styles.buttonContainers}>
                        <IconButton onClick={handleVideo} style={{ color: "white" }}>
                            {(video === true) ? <VideocamIcon /> : <VideocamOffIcon />}
                        </IconButton>
                        <IconButton onClick={handleEndCall} style={{ color: "red" }}>
                            <CallEndIcon  />
                        </IconButton>
                        <IconButton onClick={handleAudio} style={{ color: "white" }}>
                            {audio === true ? <MicIcon /> : <MicOffIcon />}
                        </IconButton>

                        {screenAvailable === true ?
                            <IconButton onClick={handleScreen} style={{ color: "white" }}>
                                {screen === true ? <ScreenShareIcon /> : <StopScreenShareIcon />}
                            </IconButton> : <></>}

                        <Badge badgeContent={newMessages} max={999} color='orange'>
                            <IconButton onClick={() => setModal(!showModal)} style={{ color: "white" }}>
                                <ChatIcon />
                            </IconButton>
                        </Badge>

                        <Badge badgeContent={participants.length} max={999} color='secondary'>
                            <IconButton onClick={() => setShowParticipants(!showParticipants)} style={{ color: "white" }}>
                                <PeopleIcon />
                            </IconButton>
                        </Badge>

                    </div>


                    <div className={styles.conferenceView}>
                        {/* Local video */}
                        <div key="local" className={styles.videoWrapper}>
                            <video
                                ref={localVideoGridRef}
                                autoPlay
                                muted
                                playsInline
                            >
                            </video>
                            <div className={styles.videoLabel}>
                                {username} (You)
                            </div>
                        </div>
                        {/* Remote videos */}
                        {videos.map((video) => (
                            <div key={video.socketId} className={styles.videoWrapper}>
                                <video
                                    data-socket={video.socketId}
                                    ref={ref => {
                                        if (ref && video.stream) {
                                            ref.srcObject = video.stream;
                                        }
                                    }}
                                    autoPlay
                                    playsInline
                                >
                                </video>
                                <div className={styles.videoLabel}>
                                    {video.username}
                                </div>
                            </div>
                        ))}
                    </div>

                </div>

            }

        </div>
    )
}
