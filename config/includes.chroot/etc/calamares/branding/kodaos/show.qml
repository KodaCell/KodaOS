/* KodaOS slideshow — schermata scura con logo KodaCell (KodaCell · Lorenzo Valente) */
import QtQuick 2.0;
import calamares.slideshow 1.0;

Presentation
{
    id: presentation

    function nextSlide() {
        presentation.goToNextSlide();
    }

    Timer {
        id: advanceTimer
        interval: 6000
        running: presentation.activatedInCalamares
        repeat: true
        onTriggered: nextSlide()
    }

    Slide {
        Rectangle {
            anchors.fill: parent
            gradient: Gradient {
                GradientStop { position: 0.0; color: "#0b0d18" }
                GradientStop { position: 1.0; color: "#141b33" }
            }
        }
        Image {
            id: logo
            source: "kodaos-logo.png"
            width: 190; height: 190
            fillMode: Image.PreserveAspectFit
            anchors.horizontalCenter: parent.horizontalCenter
            anchors.verticalCenter: parent.verticalCenter
            anchors.verticalCenterOffset: -84
        }
        Text {
            anchors.horizontalCenter: parent.horizontalCenter
            anchors.top: logo.bottom
            anchors.topMargin: 22
            text: "KodaOS 1.0 è in installazione…"
            color: "#eef2ff"
            font.pixelSize: 24
            font.bold: true
            horizontalAlignment: Text.AlignHCenter
        }
        Text {
            anchors.horizontalCenter: parent.horizontalCenter
            anchors.top: logo.bottom
            anchors.topMargin: 60
            text: "KodaCell · ideato e realizzato da Lorenzo Valente"
            color: "#9aa4c8"
            font.pixelSize: 13
            horizontalAlignment: Text.AlignHCenter
        }
    }

    Slide {
        Rectangle {
            anchors.fill: parent
            gradient: Gradient {
                GradientStop { position: 0.0; color: "#0b0d18" }
                GradientStop { position: 1.0; color: "#141b33" }
            }
        }
        Image {
            id: logo2
            source: "kodaos-logo.png"
            width: 120; height: 120
            fillMode: Image.PreserveAspectFit
            anchors.horizontalCenter: parent.horizontalCenter
            anchors.bottom: notice.top
            anchors.bottomMargin: 28
        }
        Text {
            id: notice
            anchors.centerIn: parent
            width: presentation.width - 140
            text: "Non spegnere il computer durante l’installazione."
            color: "#eef2ff"
            font.pixelSize: 26
            font.bold: true
            wrapMode: Text.WordWrap
            horizontalAlignment: Text.AlignHCenter
        }
        Text {
            anchors.horizontalCenter: parent.horizontalCenter
            anchors.top: notice.bottom
            anchors.topMargin: 18
            text: "KodaOS 1.0 · KodaCell"
            color: "#9aa4c8"
            font.pixelSize: 13
        }
    }

    Slide {
        Rectangle {
            anchors.fill: parent
            gradient: Gradient {
                GradientStop { position: 0.0; color: "#0b0d18" }
                GradientStop { position: 1.0; color: "#141b33" }
            }
        }
        Image {
            source: "kodaos-logo.png"
            width: 150; height: 150
            fillMode: Image.PreserveAspectFit
            anchors.horizontalCenter: parent.horizontalCenter
            anchors.verticalCenter: parent.verticalCenter
            anchors.verticalCenterOffset: -60
        }
        Text {
            anchors.horizontalCenter: parent.horizontalCenter
            anchors.bottom: parent.bottom
            anchors.bottomMargin: 56
            width: presentation.width - 140
            text: "Al termine, riavvia e accedi al tuo nuovo KodaOS."
            color: "#c9d3ff"
            font.pixelSize: 19
            wrapMode: Text.WordWrap
            horizontalAlignment: Text.AlignHCenter
        }
    }

    function onActivate() {
        presentation.currentSlide = 0;
    }
}
