import React, {Component} from "react";
import AudioAnalyser from "react-audio-analyser"


export default class Demo extends Component {
    constructor(props) {
        super(props)
        this.state = {
            status: ""
        }
    }


    controlAudio(status) {
        this.setState({
            status
        })
    }

    changeScheme(e) {
        this.setState({
            audioType: e.target.value
        })
    }

    render() {
        const {status, audioSrc, audioType} = this.state;
        const audioProps = {
            audioType,
            status,
            audioSrc,
            timeslice: 1000,
            startCallback: (e) => {
                console.log("succ start", e)
            },
            pauseCallback: (e) => {
                console.log("succ pause", e)
            },
            stopCallback: (e) => {
                this.setState({
                    audioSrc: window.URL.createObjectURL(e)
                })
                console.log("succ stop", e)
            },
            onRecordCallback: (e) => {
                console.log("recording", e)
            },
            errorCallback: (err) => {
                console.log("error", err)
            }
        }
        return (
            <div style={{
                textAlign:'center',
                backgroundColor:'yellow',
                borderRadius:'20px',
                }}>
                <AudioAnalyser {...audioProps} >
                    <div >
                        {status !== "recording" &&
                        <h3 onClick={() => this.controlAudio("recording")}>Start</h3>
                        }

                        {status === "recording" &&
                        <h3 onClick={() => this.controlAudio("paused")}>stop</h3>
                        }

                        <h3 onClick={() => this.controlAudio("inactive")}>play</h3>
                    </div>
                </AudioAnalyser>
                {/* <p>choose output type</p>
                <select name="" id="" onChange={(e) => this.changeScheme(e)} value={audioType}>
                    <option value="audio/webm">audio/webm（default）</option>
                    <option value="audio/wav">audio/wav</option>
                    <option value="audio/mp3">audio/mp3</option>
                </select> */}
            </div>
        );
    }
}
